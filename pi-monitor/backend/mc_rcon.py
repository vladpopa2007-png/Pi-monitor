"""Minecraft RCON and server metadata collector."""

from __future__ import annotations

import json
import os
import re
import socket
import threading
from pathlib import Path
from typing import Any

from mcrcon import MCRcon, MCRconException

MC_FORMATTING_RE = re.compile(r"§[0-9a-fk-orx]|§.", re.IGNORECASE)
ANSI_ESCAPE_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def strip_formatting(text: str) -> str:
    """Remove Minecraft section-sign formatting codes and ANSI escapes."""
    cleaned = ANSI_ESCAPE_RE.sub("", text)
    return MC_FORMATTING_RE.sub("", cleaned).strip()


def _resolve_server_file(server_dir: str, filename: str) -> Path | None:
    """Locate a server file inside MC_SERVER_DIR or an optional nested server/ directory."""
    if not server_dir:
        return None
    base = Path(server_dir)
    for candidate in (base / filename, base / "server" / filename):
        if candidate.is_file():
            return candidate
    return None


def read_server_properties(server_dir: str) -> dict[str, str]:
    """Parse key=value pairs from server.properties if available."""
    props_path = _resolve_server_file(server_dir, "server.properties")
    if props_path is None:
        return {}

    props: dict[str, str] = {}
    try:
        content = props_path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return {}

    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().replace("\\:", ":").replace("\\=", "=")
        if key:
            props[key] = value
    return props


def read_server_version(server_dir: str, props: dict[str, str]) -> str | None:
    """Read Minecraft server version from version_history.json or server.properties."""
    history_path = _resolve_server_file(server_dir, "version_history.json")
    if history_path is not None:
        try:
            data = json.loads(history_path.read_text(encoding="utf-8", errors="replace"))
            if isinstance(data, dict):
                current = data.get("currentVersion")
                if isinstance(current, str) and current.strip():
                    mc_match = re.search(r"\(MC:\s*([^)]+)\)", current)
                    if mc_match:
                        return mc_match.group(1).strip()
                    return current.strip()
        except (OSError, json.JSONDecodeError, ValueError):
            pass

    version_json_path = _resolve_server_file(server_dir, "version.json")
    if version_json_path is not None:
        try:
            data = json.loads(version_json_path.read_text(encoding="utf-8", errors="replace"))
            if isinstance(data, dict):
                name = data.get("name") or data.get("id")
                if isinstance(name, str) and name.strip():
                    return name.strip()
        except (OSError, json.JSONDecodeError, ValueError):
            pass

    for key in ("version", "server-version", "minecraft-version"):
        val = props.get(key)
        if val:
            return val

    return None


def parse_list_response(raw: str) -> tuple[int, int | None, list[str]]:
    """Parse output of the Minecraft 'list' RCON command."""
    cleaned = strip_formatting(raw)
    match = re.search(
        r"There are\s+(\d+)\s+(?:of a max of\s+(\d+)|/\s*(\d+))?\s*players online\s*:?(.*)",
        cleaned,
        re.IGNORECASE | re.DOTALL,
    )
    if not match:
        return 0, None, []

    count = int(match.group(1))
    max_str = match.group(2) or match.group(3)
    max_players = int(max_str) if max_str is not None else None
    names_part = (match.group(4) or "").strip()

    players: list[str] = []
    if names_part:
        for entry in re.split(r"[,\n]+", names_part):
            name = entry.strip()
            if name:
                players.append(name)

    return count, max_players, players


def _is_unknown_command(response: str) -> bool:
    lower = response.lower()
    return (
        "unknown or incomplete command" in lower
        or "unknown command" in lower
        or "incorrect argument" in lower
        or "syntax error" in lower
    )


def parse_forge_tps(raw: str) -> float | None:
    """Parse TPS from 'forge tps' output."""
    cleaned = strip_formatting(raw)
    if not cleaned or _is_unknown_command(cleaned):
        return None

    overall_match = re.search(
        r"Overall\s*:.*?Mean TPS\s*:\s*([0-9]+(?:\.[0-9]+)?)",
        cleaned,
        re.IGNORECASE | re.DOTALL,
    )
    if overall_match:
        return round(min(20.0, max(0.0, float(overall_match.group(1)))), 2)

    any_match = re.search(
        r"Mean TPS\s*:\s*([0-9]+(?:\.[0-9]+)?)",
        cleaned,
        re.IGNORECASE,
    )
    if any_match:
        return round(min(20.0, max(0.0, float(any_match.group(1)))), 2)

    return None


def parse_mspt_to_tps(raw: str) -> float | None:
    """Parse MSPT from 'mspt' output and convert to TPS (capped at 20.0)."""
    cleaned = strip_formatting(raw)
    if not cleaned or _is_unknown_command(cleaned):
        return None

    # Ignore window labels like "5s, 1m, 5m:" and inspect the line/values after the colon.
    target = cleaned.split(":", 1)[1] if ":" in cleaned else cleaned
    numbers = re.findall(r"(?<![a-zA-Z0-9])([0-9]+(?:\.[0-9]+)?)(?![smhd])", target)
    if not numbers:
        return None

    mspt = float(numbers[0])
    if mspt <= 0:
        return None
    tps = min(20.0, 1000.0 / mspt)
    return round(max(0.0, tps), 2)


def parse_spigot_tps(raw: str) -> float | None:
    """Parse TPS from Paper/Spigot/Bukkit 'tps' command output."""
    cleaned = strip_formatting(raw)
    if not cleaned or _is_unknown_command(cleaned):
        return None

    match = re.search(r"TPS from last[^:]*:\s*\*?([0-9]+(?:\.[0-9]+)?)", cleaned, re.IGNORECASE)
    if match:
        return round(min(20.0, max(0.0, float(match.group(1)))), 2)
    return None


def _check_tcp_reachable(host: str, port: int, timeout: float = 1.5) -> bool:
    """Perform a fast TCP handshake check before invoking MCRcon."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _query_tps(mcr: MCRcon) -> float | None:
    """Try 'forge tps', then 'mspt', then 'tps', falling back gracefully."""
    try:
        forge_out = mcr.command("forge tps")
        tps = parse_forge_tps(forge_out)
        if tps is not None:
            return tps
    except Exception:
        pass

    try:
        mspt_out = mcr.command("mspt")
        tps = parse_mspt_to_tps(mspt_out)
        if tps is not None:
            return tps
    except Exception:
        pass

    try:
        spigot_out = mcr.command("tps")
        tps = parse_spigot_tps(spigot_out)
        if tps is not None:
            return tps
    except Exception:
        pass

    return None


def get_minecraft_stats() -> dict[str, Any]:
    """Collect Minecraft server status, players, TPS, version, and world name."""
    host = os.environ.get("RCON_HOST", "localhost").strip() or "localhost"
    try:
        port = int(os.environ.get("RCON_PORT", "25575"))
    except ValueError:
        port = 25575
    password = os.environ.get("RCON_PASSWORD", "")
    server_dir = os.environ.get("MC_SERVER_DIR", "").strip()

    props = read_server_properties(server_dir)
    world_name = props.get("level-name") or None
    version = read_server_version(server_dir, props)

    if not password or not _check_tcp_reachable(host, port, timeout=1.5):
        return {
            "online": False,
            "version": version,
            "world_name": world_name,
        }

    # mcrcon uses signal.SIGALRM when timeout > 0, which only works on the main thread.
    rcon_timeout = 3 if threading.current_thread() is threading.main_thread() else 0

    try:
        with MCRcon(host, password, port=port, timeout=rcon_timeout) as mcr:
            if rcon_timeout == 0 and getattr(mcr, "socket", None) is not None:
                mcr.socket.settimeout(3.0)

            list_raw = mcr.command("list")
            player_count, max_players, players = parse_list_response(list_raw)
            tps = _query_tps(mcr)

            return {
                "online": True,
                "player_count": player_count,
                "max_players": max_players,
                "players": players,
                "tps": tps,
                "version": version,
                "world_name": world_name,
            }
    except (MCRconException, OSError, TimeoutError, ValueError, Exception):
        return {
            "online": False,
            "version": version,
            "world_name": world_name,
        }
