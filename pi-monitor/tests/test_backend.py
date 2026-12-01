"""Automated unit and endpoint tests for Pi Monitor backend."""

from __future__ import annotations

import asyncio
import importlib
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _ensure_dependency_stubs() -> None:
    """Provide minimal stdlib fallbacks only if optional third-party libs are absent."""
    if "mcrcon" not in sys.modules:
        try:
            importlib.import_module("mcrcon")
        except ImportError:
            mcrcon_mod = types.ModuleType("mcrcon")

            class MCRconException(Exception):
                pass

            class MCRcon:
                def __init__(self, *args, **kwargs):
                    self.socket = None

                def __enter__(self):
                    return self

                def __exit__(self, exc_type, exc, tb):
                    return False

                def command(self, cmd: str) -> str:
                    return ""

            mcrcon_mod.MCRcon = MCRcon
            mcrcon_mod.MCRconException = MCRconException
            sys.modules["mcrcon"] = mcrcon_mod

    if "psutil" not in sys.modules:
        try:
            importlib.import_module("psutil")
        except ImportError:
            psutil_mod = types.ModuleType("psutil")
            psutil_mod.cpu_percent = lambda interval=None: 25.0
            psutil_mod.net_io_counters = lambda: SimpleNamespace(bytes_sent=1024, bytes_recv=2048)
            psutil_mod.virtual_memory = lambda: SimpleNamespace(
                used=2 * 1024**3, total=8 * 1024**3, percent=25.0
            )
            psutil_mod.disk_usage = lambda _path: SimpleNamespace(
                used=10 * 1024**3, total=64 * 1024**3, percent=15.6
            )
            psutil_mod.boot_time = lambda: 1700000000.0
            psutil_mod.sensors_temperatures = lambda: {}
            psutil_mod.sensors_battery = lambda: None
            sys.modules["psutil"] = psutil_mod

    if "pydantic" not in sys.modules:
        try:
            importlib.import_module("pydantic")
        except ImportError:
            pydantic_mod = types.ModuleType("pydantic")

            class BaseModel:
                def __init__(self, **kwargs):
                    for key, value in kwargs.items():
                        setattr(self, key, value)

            pydantic_mod.BaseModel = BaseModel
            sys.modules["pydantic"] = pydantic_mod

    if "fastapi" not in sys.modules:
        try:
            importlib.import_module("fastapi")
        except ImportError:
            fastapi_mod = types.ModuleType("fastapi")
            cors_mod = types.ModuleType("fastapi.middleware.cors")
            middleware_mod = types.ModuleType("fastapi.middleware")
            staticfiles_mod = types.ModuleType("fastapi.staticfiles")

            class HTTPException(Exception):
                def __init__(self, status_code: int, detail: str = ""):
                    super().__init__(detail)
                    self.status_code = status_code
                    self.detail = detail

            class BackgroundTasks:
                def __init__(self):
                    self.tasks = []

                def add_task(self, fn, *args, **kwargs):
                    self.tasks.append((fn, args, kwargs))

            class Request:
                def __init__(self, host: str = "127.0.0.1"):
                    self.client = SimpleNamespace(host=host)

            def Header(default=None, **_kwargs):
                return default

            class FastAPI:
                def __init__(self, **_kwargs):
                    self.routes = []
                    self.middlewares = []

                def get(self, path: str):
                    def decorator(fn):
                        self.routes.append(("GET", path, fn))
                        return fn

                    return decorator

                def post(self, path: str):
                    def decorator(fn):
                        self.routes.append(("POST", path, fn))
                        return fn

                    return decorator

                def add_middleware(self, cls, **kwargs):
                    self.middlewares.append((cls, kwargs))

                def mount(self, *args, **kwargs):
                    pass

            class CORSMiddleware:
                pass

            class StaticFiles:
                def __init__(self, *args, **kwargs):
                    pass

            fastapi_mod.BackgroundTasks = BackgroundTasks
            fastapi_mod.FastAPI = FastAPI
            fastapi_mod.Header = Header
            fastapi_mod.HTTPException = HTTPException
            fastapi_mod.Request = Request
            cors_mod.CORSMiddleware = CORSMiddleware
            staticfiles_mod.StaticFiles = StaticFiles

            sys.modules["fastapi"] = fastapi_mod
            sys.modules["fastapi.middleware"] = middleware_mod
            sys.modules["fastapi.middleware.cors"] = cors_mod
            sys.modules["fastapi.staticfiles"] = staticfiles_mod


_ensure_dependency_stubs()

import mc_rcon  # noqa: E402
import main as backend_main  # noqa: E402


class TestMinecraftRcon(unittest.TestCase):
    def test_parse_list_response(self):
        raw = "§aThere are 2 of a max of 20 players online: §fSteve, Alex"
        count, max_players, players = mc_rcon.parse_list_response(raw)
        self.assertEqual(count, 2)
        self.assertEqual(max_players, 20)
        self.assertEqual(players, ["Steve", "Alex"])

        empty_count, empty_max, empty_players = mc_rcon.parse_list_response(
            "There are 0 / 10 players online:"
        )
        self.assertEqual(empty_count, 0)
        self.assertEqual(empty_max, 10)
        self.assertEqual(empty_players, [])

    def test_tps_parsers_and_fallbacks(self):
        forge_out = "Dim 0 (overworld): Mean tick time: 4.123 ms. Mean TPS: 20.000\nOverall: Mean tick time: 5.200 ms. Mean TPS: 19.75"
        self.assertEqual(mc_rcon.parse_forge_tps(forge_out), 19.75)

        mspt_out = "Server tick times (avg/min/max) from last 5s, 1m, 5m: 62.5/48.0/80.0 ms"
        self.assertEqual(mc_rcon.parse_mspt_to_tps(mspt_out), 16.0)

        paper_out = "§6TPS from last 1m, 5m, 15m: §a*19.95, *19.98, *20.00"
        self.assertEqual(mc_rcon.parse_spigot_tps(paper_out), 19.95)

        self.assertIsNone(mc_rcon.parse_forge_tps("Unknown command. Type /help for help."))
        self.assertIsNone(mc_rcon.parse_mspt_to_tps("Unknown or incomplete command"))

    def test_server_properties_and_version_reading(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            (root / "server.properties").write_text(
                "level-name=pi_smp\nenable-rcon=true\nrcon.port=25575\n",
                encoding="utf-8",
            )
            (root / "version_history.json").write_text(
                json.dumps({"currentVersion": "git-Paper-496 (MC: 1.20.4)"}),
                encoding="utf-8",
            )
            props = mc_rcon.read_server_properties(tmpdir)
            self.assertEqual(props.get("level-name"), "pi_smp")
            self.assertEqual(mc_rcon.read_server_version(tmpdir, props), "1.20.4")

    def test_get_minecraft_stats_handles_missing_password_and_connection_error(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            Path(tmpdir, "server.properties").write_text("level-name=offline_world\n", encoding="utf-8")
            with patch.dict(
                os.environ,
                {"MC_SERVER_DIR": tmpdir, "RCON_PASSWORD": ""},
                clear=False,
            ):
                stats = mc_rcon.get_minecraft_stats()
                self.assertFalse(stats["online"])
                self.assertEqual(stats["world_name"], "offline_world")

            with patch.dict(
                os.environ,
                {"MC_SERVER_DIR": tmpdir, "RCON_PASSWORD": "secret", "RCON_HOST": "127.0.0.1"},
                clear=False,
            ):
                with patch.object(mc_rcon, "_check_tcp_reachable", return_value=True):
                    with patch.object(mc_rcon, "MCRcon", side_effect=OSError("connection refused")):
                        failed = mc_rcon.get_minecraft_stats()
                        self.assertFalse(failed["online"])
                        self.assertEqual(failed["world_name"], "offline_world")

    def test_get_minecraft_stats_online_success(self):
        mock_client = MagicMock()
        mock_client.socket = MagicMock()
        mock_client.__enter__.return_value = mock_client
        mock_client.__exit__.return_value = False
        mock_client.command.side_effect = [
            "There are 1 of a max of 20 players online: Steve",
            "Unknown command",
            "Server tick times from last 5s, 1m, 5m: 50.0/45.0/55.0 ms",
        ]

        with tempfile.TemporaryDirectory() as tmpdir:
            Path(tmpdir, "server.properties").write_text("level-name=survival\n", encoding="utf-8")
            Path(tmpdir, "version.json").write_text(json.dumps({"name": "1.21.1"}), encoding="utf-8")
            with patch.dict(
                os.environ,
                {"MC_SERVER_DIR": tmpdir, "RCON_PASSWORD": "rcon-pass", "RCON_PORT": "25575"},
                clear=False,
            ):
                with patch.object(mc_rcon, "_check_tcp_reachable", return_value=True):
                    with patch.object(mc_rcon, "MCRcon", return_value=mock_client):
                        with patch.object(mc_rcon, "measure_minecraft_latency_ms", return_value=1.4):
                            stats = mc_rcon.get_minecraft_stats()
                            self.assertTrue(stats["online"])
                            self.assertEqual(stats["player_count"], 1)
                            self.assertEqual(stats["players"], ["Steve"])
                            self.assertEqual(stats["tps"], 20.0)
                            self.assertEqual(stats["ping_ms"], 1.4)
                            self.assertEqual(stats["version"], "1.21.1")
                            self.assertEqual(stats["world_name"], "survival")

    def test_minecraft_ping_test_utility(self):
        mock_conn = MagicMock()
        mock_conn.__enter__.return_value = mock_conn
        mock_conn.__exit__.return_value = False

        with tempfile.TemporaryDirectory() as tmpdir:
            Path(tmpdir, "server.properties").write_text("server-port=25565\n", encoding="utf-8")
            with patch.dict(
                os.environ,
                {"MC_SERVER_DIR": tmpdir, "RCON_HOST": "127.0.0.1", "RCON_PORT": "25575"},
                clear=False,
            ):
                with patch.object(mc_rcon.socket, "create_connection", return_value=mock_conn) as sock_mock:
                    res = asyncio.run(backend_main.ping_minecraft())
                    self.assertTrue(res["online"])
                    self.assertIsInstance(res["ping_ms"], float)
                    self.assertGreaterEqual(res["ping_ms"], 0.1)
                    self.assertEqual(res["port"], 25565)
                    sock_mock.assert_called_once()

                with patch.object(mc_rcon.socket, "create_connection", side_effect=OSError("refused")):
                    offline_res = mc_rcon.run_minecraft_ping_test()
                    self.assertFalse(offline_res["online"])
                    self.assertIsNone(offline_res["ping_ms"])


class TestBackendApiAndSecurity(unittest.TestCase):
    def setUp(self):
        backend_main.ACTIVE_SESSIONS.clear()
        backend_main.METRICS_HISTORY.clear()
        backend_main.EVENT_LOG.clear()
        backend_main._STATE_FLAGS["mc_offline_alerted"] = False
        backend_main._STATE_FLAGS["low_tps_alerted"] = False
        backend_main._STATE_FLAGS["low_battery_alerted"] = False
        backend_main._STATE_FLAGS["undervoltage_alerted"] = False
        backend_main.LATEST_STATS = None

    def test_collect_stats_snapshot_and_history_buffer(self):
        net_samples = iter(
            [
                SimpleNamespace(bytes_sent=10_000_000, bytes_recv=20_000_000),
                SimpleNamespace(bytes_sent=11_048_576, bytes_recv=22_097_152),
            ]
        )
        vm_mock = SimpleNamespace(used=4 * 1024**3, total=8 * 1024**3, percent=50.0)
        disk_mock = SimpleNamespace(used=20 * 1024**3, total=60 * 1024**3, percent=33.3)

        with tempfile.NamedTemporaryFile("w", delete=False) as tf:
            tf.write("54321\n")
            thermal_path = Path(tf.name)

        try:
            with patch.object(backend_main, "THERMAL_ZONE_PATH", thermal_path):
                with patch.object(backend_main.psutil, "cpu_percent", side_effect=[0.0, 42.5]):
                    with patch.object(backend_main.psutil, "net_io_counters", side_effect=lambda: next(net_samples)):
                        with patch.object(backend_main.psutil, "virtual_memory", return_value=vm_mock):
                            with patch.object(backend_main.psutil, "disk_usage", return_value=disk_mock):
                                with patch.object(backend_main.psutil, "boot_time", return_value=1700000000.0):
                                    with patch.object(
                                        backend_main,
                                        "get_minecraft_stats",
                                        return_value={"online": True, "tps": 19.6, "players": ["Alex"], "player_count": 1},
                                    ):
                                        snapshot = asyncio.run(backend_main.collect_stats_snapshot(sample_seconds=0))

            self.assertEqual(snapshot["system"]["cpu_percent"], 42.5)
            self.assertEqual(snapshot["system"]["cpu_temp_c"], 54.3)
            self.assertEqual(snapshot["system"]["ram"]["percent"], 50.0)
            self.assertEqual(snapshot["system"]["disk"]["percent"], 33.3)
            self.assertIn("battery", snapshot["system"])
            self.assertGreater(snapshot["system"]["network"]["upload_mb_s"], 0.0)
            self.assertEqual(len(snapshot["history"]), 1)
            self.assertEqual(snapshot["history"][0]["tps"], 19.6)
        finally:
            thermal_path.unlink(missing_ok=True)

    def test_battery_health_sysfs_psutil_upsc_and_alerts(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            bat = root / "BAT0"
            bat.mkdir()
            (bat / "type").write_text("Battery\n", encoding="utf-8")
            (bat / "present").write_text("1\n", encoding="utf-8")
            (bat / "capacity").write_text("84\n", encoding="utf-8")
            (bat / "status").write_text("Charging\n", encoding="utf-8")
            (bat / "voltage_now").write_text("4180000\n", encoding="utf-8")
            (bat / "charge_full").write_text("4500000\n", encoding="utf-8")
            (bat / "charge_full_design").write_text("5000000\n", encoding="utf-8")

            with patch.object(backend_main, "POWER_SUPPLY_PATH", root):
                with patch.object(backend_main, "_get_vcgencmd_undervoltage", return_value=False):
                    health = backend_main.get_battery_health()

            self.assertTrue(health["available"])
            self.assertEqual(health["percent"], 84.0)
            self.assertEqual(health["status"], "Charging")
            self.assertEqual(health["health"], "Good")
            self.assertTrue(health["plugged_in"])
            self.assertEqual(health["voltage_v"], 4.18)
            self.assertFalse(health["undervoltage"])
            self.assertEqual(health["source"], "sysfs")

            # Fallback to AC Mains only when no Battery/UPS exists
            bat_dis = root / "AC"
            bat_dis.mkdir()
            (bat_dis / "type").write_text("Mains\n", encoding="utf-8")
            (bat_dis / "online").write_text("1\n", encoding="utf-8")
            for p in bat.iterdir():
                p.unlink()
            bat.rmdir()

            with patch.object(backend_main, "POWER_SUPPLY_PATH", root):
                with patch.object(backend_main, "_get_vcgencmd_undervoltage", return_value=None):
                    with patch.object(backend_main.psutil, "sensors_battery", return_value=None, create=True):
                        ac_only = backend_main.get_battery_health()
            self.assertFalse(ac_only["available"])
            self.assertEqual(ac_only["status"], "AC Power")
            self.assertEqual(ac_only["source"], "none")

        # Test upsc (NUT) parsing
        upsc_stdout = (
            "battery.charge: 42\n"
            "battery.voltage: 12.10\n"
            "battery.runtime: 960\n"
            "ups.status: OB DISCHRG\n"
        )
        with patch.object(backend_main, "POWER_SUPPLY_PATH", Path("/nonexistent_power_supply")):
            with patch.dict(os.environ, {"UPS_NAME": "myups@localhost"}, clear=False):
                with patch.object(backend_main.shutil, "which", return_value="/usr/bin/upsc"):
                    with patch.object(
                        backend_main.subprocess,
                        "run",
                        return_value=SimpleNamespace(returncode=0, stdout=upsc_stdout, stderr=""),
                    ):
                        upsc_health = backend_main.get_battery_health()
        self.assertTrue(upsc_health["available"])
        self.assertEqual(upsc_health["percent"], 42.0)
        self.assertEqual(upsc_health["status"], "Discharging")
        self.assertFalse(upsc_health["plugged_in"])
        self.assertEqual(upsc_health["voltage_v"], 12.1)
        self.assertEqual(upsc_health["secs_left"], 960)
        self.assertEqual(upsc_health["source"], "upsc")

        # Test low battery + undervoltage alert events in snapshot
        net_samples = iter(
            [
                SimpleNamespace(bytes_sent=1000, bytes_recv=1000),
                SimpleNamespace(bytes_sent=2000, bytes_recv=2000),
            ]
        )
        vm_mock = SimpleNamespace(used=2 * 1024**3, total=8 * 1024**3, percent=25.0)
        disk_mock = SimpleNamespace(used=10 * 1024**3, total=60 * 1024**3, percent=16.7)
        low_bat = {
            "available": True,
            "percent": 14.0,
            "status": "Discharging",
            "health": "Low",
            "plugged_in": False,
            "voltage_v": 3.52,
            "secs_left": 180,
            "undervoltage": True,
            "source": "sysfs",
        }
        with patch.object(backend_main, "get_cpu_temperature", return_value=50.0):
            with patch.object(backend_main, "get_battery_health", return_value=low_bat):
                with patch.object(backend_main.psutil, "cpu_percent", return_value=20.0):
                    with patch.object(backend_main.psutil, "net_io_counters", side_effect=lambda: next(net_samples)):
                        with patch.object(backend_main.psutil, "virtual_memory", return_value=vm_mock):
                            with patch.object(backend_main.psutil, "disk_usage", return_value=disk_mock):
                                with patch.object(backend_main.psutil, "boot_time", return_value=1700000000.0):
                                    with patch.object(backend_main, "get_minecraft_stats", return_value={"online": True, "tps": 20.0}):
                                        snap = asyncio.run(backend_main.collect_stats_snapshot(sample_seconds=0))

        msgs = [ev["message"] for ev in snap["events"]]
        self.assertTrue(any("Low UPS battery alert (14%)" in m for m in msgs))
        self.assertTrue(any("Raspberry Pi undervoltage detected" in m for m in msgs))

    def test_trusted_ip_cidr_validation(self):
        with patch.dict(os.environ, {"TRUSTED_CIDRS": "127.0.0.1/32,192.168.1.0/24"}, clear=False):
            self.assertTrue(backend_main._is_trusted_ip("127.0.0.1"))
            self.assertTrue(backend_main._is_trusted_ip("192.168.1.42"))
            self.assertFalse(backend_main._is_trusted_ip("8.8.8.8"))
            self.assertFalse(backend_main._is_trusted_ip(None))
            self.assertFalse(backend_main._is_trusted_ip("not-an-ip"))

    def test_login_logout_and_action_authorization(self):
        trusted_req = SimpleNamespace(client=SimpleNamespace(host="192.168.1.25"))
        untrusted_req = SimpleNamespace(client=SimpleNamespace(host="203.0.113.10"))

        with patch.dict(
            os.environ,
            {
                "ACTION_SECRET": "super-secret-pass",
                "TRUSTED_CIDRS": "127.0.0.1/32,192.168.1.0/24",
                "MC_SERVICE_NAME": "minecraft",
            },
            clear=False,
        ):
            # Wrong passcode rejected
            with self.assertRaises(backend_main.HTTPException) as bad_ctx:
                asyncio.run(backend_main.login(backend_main.LoginRequest(secret="wrong"), trusted_req))
            self.assertEqual(bad_ctx.exception.status_code, 403)

            # Untrusted IP rejected even with valid passcode
            with self.assertRaises(backend_main.HTTPException) as ip_ctx:
                asyncio.run(backend_main.login(backend_main.LoginRequest(secret="super-secret-pass"), untrusted_req))
            self.assertEqual(ip_ctx.exception.status_code, 403)

            # Valid login issues bearer token stored hashed server-side
            auth_res = asyncio.run(
                backend_main.login(backend_main.LoginRequest(secret="super-secret-pass"), trusted_req)
            )
            token = auth_res["token"]
            self.assertTrue(token)
            self.assertNotIn(token, backend_main.ACTIVE_SESSIONS)
            self.assertIn(backend_main._hash_token(token), backend_main.ACTIVE_SESSIONS)

            # Missing Authorization rejected on /action
            bg = backend_main.BackgroundTasks()
            with self.assertRaises(backend_main.HTTPException) as no_auth_ctx:
                asyncio.run(
                    backend_main.perform_action(
                        backend_main.ActionRequest(action="restart_server"),
                        trusted_req,
                        bg,
                        authorization=None,
                    )
                )
            self.assertEqual(no_auth_ctx.exception.status_code, 401)

            # Valid Bearer token restarts service
            completed = SimpleNamespace(returncode=0, stdout="", stderr="")
            with patch.object(backend_main.subprocess, "run", return_value=completed) as run_mock:
                action_res = asyncio.run(
                    backend_main.perform_action(
                        backend_main.ActionRequest(action="restart_server"),
                        trusted_req,
                        bg,
                        authorization=f"Bearer {token}",
                    )
                )
            self.assertEqual(action_res["status"], "ok")
            self.assertEqual(action_res["action"], "restart_server")
            run_mock.assert_called_once()

            # Reboot queues delayed reboot background task
            reboot_bg = backend_main.BackgroundTasks()
            reboot_res = asyncio.run(
                backend_main.perform_action(
                    backend_main.ActionRequest(action="reboot"),
                    trusted_req,
                    reboot_bg,
                    authorization=f"Bearer {token}",
                )
            )
            self.assertEqual(reboot_res["action"], "reboot")
            self.assertEqual(len(reboot_bg.tasks), 1)

            # Logout revokes session
            asyncio.run(backend_main.logout(authorization=f"Bearer {token}"))
            with self.assertRaises(backend_main.HTTPException) as revoked_ctx:
                asyncio.run(
                    backend_main.perform_action(
                        backend_main.ActionRequest(action="restart_server"),
                        trusted_req,
                        bg,
                        authorization=f"Bearer {token}",
                    )
                )
            self.assertEqual(revoked_ctx.exception.status_code, 401)

            # Verify events recorded by /action and exposed by /events
            events_res = asyncio.run(backend_main.get_events())
            messages = [ev["message"] for ev in events_res["events"]]
            self.assertTrue(any("Raspberry Pi reboot initiated" in m for m in messages))
            self.assertTrue(any("Server restarted" in m for m in messages))

    def test_critical_events_on_offline_and_low_tps(self):
        net_samples = iter(
            [
                SimpleNamespace(bytes_sent=1000, bytes_recv=1000),
                SimpleNamespace(bytes_sent=2000, bytes_recv=2000),
                SimpleNamespace(bytes_sent=3000, bytes_recv=3000),
                SimpleNamespace(bytes_sent=4000, bytes_recv=4000),
            ]
        )
        vm_mock = SimpleNamespace(used=2 * 1024**3, total=8 * 1024**3, percent=25.0)
        disk_mock = SimpleNamespace(used=10 * 1024**3, total=60 * 1024**3, percent=16.7)

        with patch.object(backend_main, "get_cpu_temperature", return_value=52.0):
            with patch.object(backend_main.psutil, "cpu_percent", return_value=20.0):
                with patch.object(backend_main.psutil, "net_io_counters", side_effect=lambda: next(net_samples)):
                    with patch.object(backend_main.psutil, "virtual_memory", return_value=vm_mock):
                        with patch.object(backend_main.psutil, "disk_usage", return_value=disk_mock):
                            with patch.object(backend_main.psutil, "boot_time", return_value=1700000000.0):
                                with patch.object(
                                    backend_main,
                                    "get_minecraft_stats",
                                    return_value={"online": False},
                                ):
                                    snap_offline = asyncio.run(backend_main.collect_stats_snapshot(sample_seconds=0))

                                with patch.object(
                                    backend_main,
                                    "get_minecraft_stats",
                                    return_value={"online": True, "tps": 13.8},
                                ):
                                    snap_low_tps = asyncio.run(backend_main.collect_stats_snapshot(sample_seconds=0))

        self.assertTrue(any("unreachable" in ev["message"] for ev in snap_offline["events"]))
        msgs = [ev["message"] for ev in snap_low_tps["events"]]
        self.assertTrue(any("back online" in m for m in msgs))
        self.assertTrue(any("Low Minecraft TPS detected (13.8)" in m for m in msgs))


if __name__ == "__main__":
    unittest.main()
