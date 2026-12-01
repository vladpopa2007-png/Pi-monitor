"""FastAPI backend for Pi Monitor."""

from __future__ import annotations

import asyncio
import hmac
import os
import re
import subprocess
import time
from pathlib import Path
from typing import Any, Literal

import psutil
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from mc_rcon import get_minecraft_stats

THERMAL_ZONE_PATH = Path("/sys/class/thermal/thermal_zone0/temp")
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
SERVICE_NAME_RE = re.compile(r"^[a-zA-Z0-9_.@-]+$")

app = FastAPI(title="Pi Monitor", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ActionRequest(BaseModel):
    action: Literal["restart_server", "reboot"]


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


@app.get("/stats")
async def get_stats() -> dict[str, Any]:
    """Collect Raspberry Pi system metrics and Minecraft RCON stats."""
    # Prime CPU measurement and sample network counters over 1 second.
    psutil.cpu_percent(interval=None)
    t_start = time.monotonic()
    net_start = psutil.net_io_counters()

    await asyncio.sleep(1.0)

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

    try:
        minecraft = get_minecraft_stats()
    except Exception:
        minecraft = {"online": False}

    return {
        "timestamp": int(time.time()),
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
            "network": {
                "upload_mb_s": upload_mb_s,
                "download_mb_s": download_mb_s,
            },
            "uptime_seconds": uptime_seconds,
        },
        "minecraft": minecraft,
    }


@app.post("/action")
async def perform_action(
    payload: ActionRequest,
    background_tasks: BackgroundTasks,
    x_action_secret: str | None = Header(default=None, alias="X-Action-Secret"),
) -> dict[str, str]:
    """Execute protected administrative actions authenticated by X-Action-Secret."""
    configured_secret = os.environ.get("ACTION_SECRET", "")
    if not configured_secret:
        raise HTTPException(status_code=503, detail="ACTION_SECRET is not configured on the server")

    if not x_action_secret or not hmac.compare_digest(x_action_secret, configured_secret):
        raise HTTPException(status_code=403, detail="Invalid or missing X-Action-Secret header")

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

        return {
            "status": "ok",
            "action": "restart_server",
            "message": f"Service '{service_name}' restarted",
        }

    if payload.action == "reboot":
        background_tasks.add_task(_delayed_reboot)
        return {
            "status": "ok",
            "action": "reboot",
            "message": "Raspberry Pi reboot initiated",
        }

    raise HTTPException(status_code=400, detail="Unsupported action")


if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000)
