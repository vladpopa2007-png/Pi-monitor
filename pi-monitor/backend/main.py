"""FastAPI backend for Pi Monitor."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import ipaddress
import os
import re
import secrets
import shutil
import subprocess
import time
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import psutil
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from mc_rcon import (
    MCRconException,
    get_minecraft_stats,
    run_minecraft_ping_test,
    rcon_say,
    rcon_op,
    rcon_deop,
    rcon_whitelist,
    rcon_kick,
    rcon_ban,
    rcon_pardon,
    rcon_stop,
    rcon_save_all,
    rcon_command,
)

THERMAL_ZONE_PATH = Path("/sys/class/thermal/thermal_zone0/temp")
POWER_SUPPLY_PATH = Path("/sys/class/power_supply")
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
SERVICE_NAME_RE = re.compile(r"^[a-zA-Z0-9_.@-]+$")
DEFAULT_TRUSTED_CIDRS = (
    "127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7,fe80::/10"
)
HISTORY_MAX_POINTS = 120
EVENT_LOG_MAX_ITEMS = 50
MAX_SESSIONS = 32

METRICS_HISTORY: deque[dict[str, Any]] = deque(maxlen=HISTORY_MAX_POINTS)
EVENT_LOG: deque[dict[str, Any]] = deque(maxlen=EVENT_LOG_MAX_ITEMS)
ACTIVE_SESSIONS: dict[str, float] = {}
LATEST_STATS: dict[str, Any] | None = None
_EVENT_SEQ = 0
_STATE_FLAGS: dict[str, bool] = {
    "mc_offline_alerted": False,
    "low_tps_alerted": False,
    "low_battery_alerted": False,
    "undervoltage_alerted": False,
}


def _record_event(message: str, severity: str = "info", event_type: str = "system", timestamp: int | None = None) -> dict[str, Any]:
    """Append a structured event to the rolling in-memory critical event log."""
    global _EVENT_SEQ
    _EVENT_SEQ += 1
    entry = {
        "id": f"srv-{_EVENT_SEQ}",
        "timestamp": int(time.time()) if timestamp is None else timestamp,
        "severity": severity,
        "type": event_type,
        "message": message,
    }
    EVENT_LOG.appendleft(entry)
    return entry


def _get_session_ttl() -> int:
    try:
        return max(60, int(os.environ.get("SESSION_TTL_SECONDS", "3600")))
    except ValueError:
        return 3600


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _prune_expired_sessions(now: float | None = None) -> None:
    current = time.monotonic() if now is None else now
    expired = [k for k, exp in ACTIVE_SESSIONS.items() if exp <= current]
    for key in expired:
        ACTIVE_SESSIONS.pop(key, None)


def _extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def _is_trusted_ip(client_host: str | None) -> bool:
    raw_cidrs = os.environ.get("TRUSTED_CIDRS", DEFAULT_TRUSTED_CIDRS).strip()
    if raw_cidrs == "*":
        return True
    if not client_host:
        return False

    try:
        addr = ipaddress.ip_address(client_host)
    except ValueError:
        return False

    for entry in raw_cidrs.split(","):
        cidr = entry.strip()
        if not cidr:
            continue
        try:
            network = ipaddress.ip_network(cidr, strict=False)
        except ValueError:
            continue
        if addr in network:
            return True
    return False


def _require_trusted_client(request: Request) -> None:
    client_host = request.client.host if request.client else None
    if not _is_trusted_ip(client_host):
        raise HTTPException(
            status_code=403,
            detail="Administrative actions are restricted to trusted local network devices",
        )


def _require_authenticated_session(authorization: str | None) -> str:
    token = _extract_bearer_token(authorization)
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required")

    now = time.monotonic()
    _prune_expired_sessions(now)
    token_hash = _hash_token(token)
    expires_at = ACTIVE_SESSIONS.get(token_hash)
    if expires_at is None or expires_at <= now:
        ACTIVE_SESSIONS.pop(token_hash, None)
        raise HTTPException(status_code=401, detail="Session expired or invalid")
    return token_hash


def _require_minecraft_auth(
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> None:
    """Require trusted IP + valid Bearer session for Minecraft control endpoints."""
    _require_trusted_client(request)
    _require_authenticated_session(authorization)


def get_cpu_temperature() -> float | None:
    """Read Raspberry Pi CPU temperature in Celsius from thermal_zone0."""
    try:
        raw = THERMAL_ZONE_PATH.read_text(encoding="utf-8").strip()
        return round(float(raw) / 1000.0, 1)
    except (OSError, ValueError):
        pass

    try:
        temps = psutil.sensors_temperatures()
        if temps:
            for entries in temps.values():
                if entries:
                    return round(float(entries[0].current), 1)
    except (AttributeError, OSError, ValueError):
        pass

    return None


def _read_sysfs_text(path: Path) -> str | None:
    try:
        return path.read_text(encoding="utf-8").strip()
    except OSError:
        return None


def _read_sysfs_float(path: Path) -> float | None:
    raw = _read_sysfs_text(path)
    if raw is None:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def _get_vcgencmd_undervoltage() -> bool | None:
    """Check Raspberry Pi firmware throttle flags via vcgencmd if present."""
    if not shutil.which("vcgencmd"):
        return None
    try:
        res = subprocess.run(
            ["vcgencmd", "get_throttled"],
            capture_output=True,
            text=True,
            timeout=1.5,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if res.returncode != 0:
        return None
    match = re.search(r"throttled=0x([0-9a-fA-F]+)", res.stdout)
    if not match:
        return None
    flags = int(match.group(1), 16)
    return bool(flags & 0x1)


def _derive_sysfs_health(supply_dir: Path) -> str:
    explicit = _read_sysfs_text(supply_dir / "health")
    if explicit and explicit.lower() != "unknown":
        return explicit

    for now_key, design_key in (("charge_full", "charge_full_design"), ("energy_full", "energy_full_design")):
        full_val = _read_sysfs_float(supply_dir / now_key)
        design_val = _read_sysfs_float(supply_dir / design_key)
        if full_val is not None and design_val is not None and design_val > 0:
            ratio = (full_val / design_val) * 100.0
            if ratio >= 80.0:
                return "Good"
            if ratio >= 60.0:
                return "Fair"
            return "Degraded"
    return "Good"


def _read_upsc_battery(ups_name: str, undervoltage: bool | None) -> dict[str, Any] | None:
    """Query Network UPS Tools (NUT) upsc output when UPS_NAME is configured."""
    if not ups_name or not shutil.which("upsc"):
        return None
    try:
        res = subprocess.run(
            ["upsc", ups_name],
            capture_output=True,
            text=True,
            timeout=2.0,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if res.returncode != 0:
        return None

    kv: dict[str, str] = {}
    for line in res.stdout.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            kv[k.strip()] = v.strip()

    if not kv:
        return None

    def _float_val(key: str) -> float | None:
        try:
            return float(kv[key]) if key in kv else None
        except ValueError:
            return None

    percent = _float_val("battery.charge")
    if percent is not None:
        percent = round(max(0.0, min(100.0, percent)), 1)
    voltage_v = _float_val("battery.voltage")
    if voltage_v is not None:
        voltage_v = round(voltage_v, 2)
    runtime_s = _float_val("battery.runtime")
    secs_left = int(runtime_s) if runtime_s is not None and runtime_s > 0 else None

    raw_status = kv.get("ups.status", "").upper().split()
    if "OB" in raw_status:
        status = "Discharging"
        plugged_in = False
    elif "CHRG" in raw_status:
        status = "Charging"
        plugged_in = True
    elif "OL" in raw_status:
        status = "Full" if (percent is not None and percent >= 99.0) else "Charging"
        plugged_in = True
    else:
        status = kv.get("ups.status") or "Unknown"
        plugged_in = None

    if "RB" in raw_status:
        health = "Replace"
    elif "LB" in raw_status:
        health = "Low"
    else:
        health = "Good"

    return {
        "available": True,
        "percent": percent,
        "status": status,
        "health": health,
        "plugged_in": plugged_in,
        "voltage_v": voltage_v,
        "secs_left": secs_left,
        "undervoltage": undervoltage,
        "source": "upsc",
    }


def get_battery_health() -> dict[str, Any]:
    """Collect battery and power status from sysfs UPS/battery, NUT (upsc), or psutil."""
    undervoltage = _get_vcgencmd_undervoltage()
    ac_online = False

    if POWER_SUPPLY_PATH.is_dir():
        try:
            entries = sorted(POWER_SUPPLY_PATH.iterdir(), key=lambda p: p.name)
        except OSError:
            entries = []

        for entry in entries:
            if not entry.is_dir():
                continue
            supply_type = (_read_sysfs_text(entry / "type") or "").lower()
            if supply_type in {"mains", "usb"}:
                if _read_sysfs_text(entry / "online") == "1":
                    ac_online = True
                continue

            if supply_type not in {"battery", "ups"}:
                continue
            if _read_sysfs_text(entry / "present") == "0":
                continue

            capacity = _read_sysfs_float(entry / "capacity")
            if capacity is None:
                for now_k, full_k in (("energy_now", "energy_full"), ("charge_now", "charge_full")):
                    now_v = _read_sysfs_float(entry / now_k)
                    full_v = _read_sysfs_float(entry / full_k)
                    if now_v is not None and full_v is not None and full_v > 0:
                        capacity = (now_v / full_v) * 100.0
                        break

            percent = round(max(0.0, min(100.0, capacity)), 1) if capacity is not None else None
            status_raw = _read_sysfs_text(entry / "status") or "Unknown"
            status_norm = status_raw.lower()
            if status_norm == "discharging":
                plugged_in: bool | None = False
            elif status_norm in {"charging", "full", "not charging"}:
                plugged_in = True
            else:
                plugged_in = True if ac_online else None

            voltage_uv = _read_sysfs_float(entry / "voltage_now")
            voltage_v = round(voltage_uv / 1_000_000.0, 2) if voltage_uv is not None else None

            tte_s = _read_sysfs_float(entry / "time_to_empty_now")
            secs_left = int(tte_s) if tte_s is not None and tte_s > 0 else None

            return {
                "available": True,
                "percent": percent,
                "status": status_raw,
                "health": _derive_sysfs_health(entry),
                "plugged_in": plugged_in,
                "voltage_v": voltage_v,
                "secs_left": secs_left,
                "undervoltage": undervoltage,
                "source": "sysfs",
            }

    ups_name = os.environ.get("UPS_NAME", "").strip()
    if ups_name:
        upsc_data = _read_upsc_battery(ups_name, undervoltage)
        if upsc_data is not None:
            return upsc_data

    try:
        sensors_battery_fn = getattr(psutil, "sensors_battery", None)
        bat = sensors_battery_fn() if callable(sensors_battery_fn) else None
        if bat is not None and getattr(bat, "percent", None) is not None:
            percent = round(max(0.0, min(100.0, float(bat.percent))), 1)
            plugged_raw = getattr(bat, "power_plugged", None)
            plugged_in = bool(plugged_raw) if plugged_raw is not None else None
            secs_raw = getattr(bat, "secsleft", None)
            secs_left = int(secs_raw) if isinstance(secs_raw, (int, float)) and secs_raw > 0 else None

            if plugged_in is True:
                status = "Full" if percent >= 99.0 else "Charging"
            elif plugged_in is False:
                status = "Discharging"
            else:
                status = "Unknown"

            return {
                "available": True,
                "percent": percent,
                "status": status,
                "health": "Low" if (percent < 20.0 and plugged_in is False) else "Good",
                "plugged_in": plugged_in,
                "voltage_v": None,
                "secs_left": secs_left,
                "undervoltage": undervoltage,
                "source": "psutil",
            }
    except (AttributeError, OSError, ValueError):
        pass

    return {
        "available": False,
        "percent": None,
        "status": "AC Power" if ac_online else "No UPS detected",
        "health": "AC Only" if ac_online else "Unavailable",
        "plugged_in": True if ac_online else None,
        "voltage_v": None,
        "secs_left": None,
        "undervoltage": undervoltage,
        "source": "none",
    }


def _build_privileged_cmd(args: list[str]) -> list[str]:
    """Prefix command with non-interactive sudo when not running as root."""
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        return args
    return ["sudo", "-n", *args]


async def _delayed_reboot() -> None:
    """Wait briefly so the HTTP response flushes before triggering system reboot."""
    await asyncio.sleep(0.5)
    cmd = _build_privileged_cmd(["systemctl", "reboot"])
    try:
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        pass


async def collect_stats_snapshot(sample_seconds: float = 1.0) -> dict[str, Any]:
    """Collect system and Minecraft metrics and append to rolling history."""
    global LATEST_STATS

    psutil.cpu_percent(interval=None)
    t_start = time.monotonic()
    net_start = psutil.net_io_counters()

    if sample_seconds > 0:
        await asyncio.sleep(sample_seconds)

    t_end = time.monotonic()
    net_end = psutil.net_io_counters()
    elapsed = max(t_end - t_start, 0.001)

    cpu_percent = round(psutil.cpu_percent(interval=None), 1)
    upload_mb_s = round(max(0, net_end.bytes_sent - net_start.bytes_sent) / (1024 * 1024) / elapsed, 3)
    download_mb_s = round(max(0, net_end.bytes_recv - net_start.bytes_recv) / (1024 * 1024) / elapsed, 3)

    vm = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    uptime_seconds = int(max(0.0, time.time() - psutil.boot_time()))
    cpu_temp_c = get_cpu_temperature()
    battery = get_battery_health()

    try:
        minecraft = get_minecraft_stats()
    except Exception:
        minecraft = {"online": False}

    now_ts = int(time.time())
    mc_online = bool(minecraft.get("online"))
    mc_tps = minecraft.get("tps") if mc_online else None

    if not mc_online and not _STATE_FLAGS["mc_offline_alerted"]:
        _STATE_FLAGS["mc_offline_alerted"] = True
        _record_event("Minecraft server unreachable via RCON", severity="critical", event_type="minecraft", timestamp=now_ts)
    elif mc_online and _STATE_FLAGS["mc_offline_alerted"]:
        _STATE_FLAGS["mc_offline_alerted"] = False
        _record_event("Minecraft server back online", severity="info", event_type="minecraft", timestamp=now_ts)

    if isinstance(mc_tps, (int, float)) and mc_tps < 15.0:
        if not _STATE_FLAGS["low_tps_alerted"]:
            _STATE_FLAGS["low_tps_alerted"] = True
            _record_event(f"Low Minecraft TPS detected ({mc_tps:.1f})", severity="critical", event_type="minecraft", timestamp=now_ts)
    else:
        _STATE_FLAGS["low_tps_alerted"] = False

    bat_pct = battery.get("percent")
    bat_low = bool(
        battery.get("available")
        and isinstance(bat_pct, (int, float))
        and bat_pct < 20.0
        and battery.get("plugged_in") is False
    )
    if bat_low and not _STATE_FLAGS["low_battery_alerted"]:
        _STATE_FLAGS["low_battery_alerted"] = True
        _record_event(f"Low UPS battery alert ({bat_pct:.0f}%)", severity="critical", event_type="power", timestamp=now_ts)
    elif not bat_low:
        _STATE_FLAGS["low_battery_alerted"] = False

    undervoltage_now = battery.get("undervoltage") is True
    if undervoltage_now and not _STATE_FLAGS["undervoltage_alerted"]:
        _STATE_FLAGS["undervoltage_alerted"] = True
        _record_event("Raspberry Pi undervoltage detected", severity="critical", event_type="power", timestamp=now_ts)
    elif not undervoltage_now:
        _STATE_FLAGS["undervoltage_alerted"] = False

    METRICS_HISTORY.append(
        {
            "timestamp": now_ts,
            "cpu_percent": cpu_percent,
            "cpu_temp_c": cpu_temp_c,
            "tps": mc_tps,
        }
    )

    snapshot = {
        "timestamp": now_ts,
        "system": {
            "cpu_percent": cpu_percent,
            "ram": {
                "used_gb": round(vm.used / (1024 ** 3), 2),
                "total_gb": round(vm.total / (1024 ** 3), 2),
                "percent": round(vm.percent, 1),
            },
            "disk": {
                "used_gb": round(disk.used / (1024 ** 3), 2),
                "total_gb": round(disk.total / (1024 ** 3), 2),
                "percent": round(disk.percent, 1),
            },
            "cpu_temp_c": cpu_temp_c,
            "battery": battery,
            "network": {
                "upload_mb_s": upload_mb_s,
                "download_mb_s": download_mb_s,
            },
            "uptime_seconds": uptime_seconds,
        },
        "minecraft": minecraft,
        "history": list(METRICS_HISTORY),
        "events": list(EVENT_LOG),
    }
    LATEST_STATS = snapshot
    return snapshot


async def _background_sampler() -> None:
    """Continuously sample system and Minecraft telemetry every ~5 seconds."""
    while True:
        try:
            await collect_stats_snapshot(sample_seconds=1.0)
        except asyncio.CancelledError:
            raise
        except Exception:
            pass
        await asyncio.sleep(4.0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_background_sampler())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Pi Monitor", version="1.1.0", lifespan=lifespan)

_allowed_origins_raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
if _allowed_origins_raw:
    _allowed_origins = [o.strip() for o in _allowed_origins_raw.split(",") if o.strip() and o.strip() != "*"]
    if _allowed_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=_allowed_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST"],
            allow_headers=["Content-Type", "Authorization"],
        )


class LoginRequest(BaseModel):
    secret: str


class ActionRequest(BaseModel):
    action: Literal["restart_server", "reboot"]


class MinecraftCommandRequest(BaseModel):
    command: str


class MinecraftSayRequest(BaseModel):
    message: str


class MinecraftOpRequest(BaseModel):
    player: str


class MinecraftDeopRequest(BaseModel):
    player: str


class MinecraftWhitelistRequest(BaseModel):
    action: Literal["add", "remove", "list"]
    player: str | None = None


class MinecraftKickRequest(BaseModel):
    player: str
    reason: str | None = None


class MinecraftBanRequest(BaseModel):
    player: str
    reason: str | None = None


class MinecraftPardonRequest(BaseModel):
    player: str


@app.get("/stats")
async def get_stats() -> dict[str, Any]:
    """Return latest Raspberry Pi system metrics, Minecraft status, rolling history, and recent events."""
    if LATEST_STATS is not None:
        return {**LATEST_STATS, "history": list(METRICS_HISTORY), "events": list(EVENT_LOG)}
    return await collect_stats_snapshot(sample_seconds=1.0)


@app.get("/history")
async def get_history() -> dict[str, Any]:
    """Return the rolling history buffer of CPU, temperature, and TPS samples."""
    return {"history": list(METRICS_HISTORY)}


@app.get("/events")
async def get_events() -> dict[str, Any]:
    """Return recent critical system and Minecraft events."""
    return {"events": list(EVENT_LOG)}


@app.get("/minecraft/ping")
async def ping_minecraft() -> dict[str, Any]:
    """Measure internal loopback network latency (ms) to the Minecraft server."""
    return await asyncio.to_thread(run_minecraft_ping_test)


@app.post("/auth/login")
async def login(payload: LoginRequest, request: Request) -> dict[str, Any]:
    """Exchange the server-side ACTION_SECRET for a short-lived in-memory Bearer token."""
    _require_trusted_client(request)

    configured_secret = os.environ.get("ACTION_SECRET", "")
    if not configured_secret:
        raise HTTPException(status_code=503, detail="ACTION_SECRET is not configured on the server")

    if not payload.secret or not hmac.compare_digest(payload.secret, configured_secret):
        raise HTTPException(status_code=403, detail="Invalid administrator passcode")

    now = time.monotonic()
    _prune_expired_sessions(now)
    if len(ACTIVE_SESSIONS) >= MAX_SESSIONS:
        oldest_key = min(ACTIVE_SESSIONS, key=ACTIVE_SESSIONS.get)
        ACTIVE_SESSIONS.pop(oldest_key, None)

    ttl = _get_session_ttl()
    token = secrets.token_urlsafe(32)
    ACTIVE_SESSIONS[_hash_token(token)] = now + ttl
    return {"token": token, "expires_in": ttl}


@app.post("/auth/logout")
async def logout(
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, str]:
    """Revoke the active Bearer session token."""
    token = _extract_bearer_token(authorization)
    if token:
        ACTIVE_SESSIONS.pop(_hash_token(token), None)
    return {"status": "ok"}


@app.post("/action")
async def perform_action(
    payload: ActionRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, str]:
    """Execute protected administrative actions authenticated via Bearer session token."""
    _require_trusted_client(request)
    _require_authenticated_session(authorization)

    if payload.action == "restart_server":
        service_name = os.environ.get("MC_SERVICE_NAME", "minecraft").strip() or "minecraft"
        if not SERVICE_NAME_RE.fullmatch(service_name):
            raise HTTPException(status_code=400, detail="Invalid MC_SERVICE_NAME configuration")

        cmd = _build_privileged_cmd(["systemctl", "restart", service_name])
        try:
            result = await asyncio.to_thread(
                subprocess.run,
                cmd,
                capture_output=True,
                text=True,
                timeout=20,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(status_code=504, detail="Timed out restarting Minecraft service") from exc
        except OSError as exc:
            raise HTTPException(status_code=500, detail=f"Failed to execute systemctl: {exc}") from exc

        if result.returncode != 0:
            err_detail = result.stderr.strip() or result.stdout.strip() or "systemctl restart failed"
            raise HTTPException(status_code=500, detail=err_detail)

        _record_event(f"Server restarted (service '{service_name}')", severity="warn", event_type="action")
        return {
            "status": "ok",
            "action": "restart_server",
            "message": f"Service '{service_name}' restarted",
        }

    if payload.action == "reboot":
        _record_event("Raspberry Pi reboot initiated", severity="critical", event_type="action")
        background_tasks.add_task(_delayed_reboot)
        return {
            "status": "ok",
            "action": "reboot",
            "message": "Raspberry Pi reboot initiated",
        }

    raise HTTPException(status_code=400, detail="Unsupported action")


@app.post("/minecraft/command")
async def minecraft_command(
    payload: MinecraftCommandRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Run an arbitrary RCON command on the Minecraft server."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_command, payload.command)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "command": payload.command, "response": response}


@app.post("/minecraft/say")
async def minecraft_say(
    payload: MinecraftSayRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Broadcast a message to all players on the Minecraft server."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_say, payload.message)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "response": response}


@app.post("/minecraft/op")
async def minecraft_op(
    payload: MinecraftOpRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Give operator status to a Minecraft player."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_op, payload.player)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "player": payload.player, "response": response}


@app.post("/minecraft/deop")
async def minecraft_deop(
    payload: MinecraftDeopRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Remove operator status from a Minecraft player."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_deop, payload.player)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "player": payload.player, "response": response}


@app.post("/minecraft/whitelist")
async def minecraft_whitelist(
    payload: MinecraftWhitelistRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Manage the Minecraft whitelist: add, remove, or list players."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_whitelist, payload.action, payload.player)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "ok", "action": payload.action, "player": payload.player, "response": response}


@app.post("/minecraft/kick")
async def minecraft_kick(
    payload: MinecraftKickRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Kick a player from the Minecraft server."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_kick, payload.player, payload.reason)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "player": payload.player, "response": response}


@app.post("/minecraft/ban")
async def minecraft_ban(
    payload: MinecraftBanRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Ban a player from the Minecraft server."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_ban, payload.player, payload.reason)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "player": payload.player, "response": response}


@app.post("/minecraft/pardon")
async def minecraft_pardon(
    payload: MinecraftPardonRequest,
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Pardon (unban) a Minecraft player."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_pardon, payload.player)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "player": payload.player, "response": response}


@app.post("/minecraft/save-all")
async def minecraft_save_all(
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Flush all Minecraft world data to disk."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_save_all)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "response": response}


@app.post("/minecraft/stop")
async def minecraft_stop(
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict[str, Any]:
    """Stop the Minecraft server."""
    _require_minecraft_auth(request, authorization)
    try:
        response = await asyncio.to_thread(rcon_stop)
    except MCRconException as exc:
        raise HTTPException(status_code=502, detail=f"RCON error: {exc}") from exc
    except OSError as exc:
        raise HTTPException(status_code=502, detail=f"RCON connection failed: {exc}") from exc
    return {"status": "ok", "response": response}


if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000)
