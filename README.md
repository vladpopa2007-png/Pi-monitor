# Pi Monitor

A lightweight Raspberry Pi system and Minecraft server remote monitoring dashboard built with **FastAPI**, **`psutil`**, **`mcrcon`**, and **vanilla HTML/CSS/JS**. Designed for Raspberry Pi OS (Debian-based) and tuned for both desktop browsers and compact **480×320** Pi displays.

## Features

- **System Telemetry (`GET /stats`)**
  - **CPU Usage**: Live utilization percentage with thin progress bar and color thresholds.
  - **RAM & Root Disk (`/`)**: Used/total GB, percentage, and threshold progress bars.
  - **CPU Temperature**: Reads `/sys/class/thermal/thermal_zone0/temp` (with `psutil.sensors_temperatures()` fallback) and displays thermal state (`Normal`, `Warm`, `Hot`).
  - **Network Throughput**: Real-time upload and download speeds in `MB/s` computed over a 1-second `psutil.net_io_counters()` diff.
  - **Clock & Uptime**: Live 1-second local clock and formatted system uptime from `psutil.boot_time()`.
- **Minecraft Server Monitoring (`mcrcon`)**
  - **Server Status**: Green/red status indicator; gracefully returns `{"online": false}` if RCON is unreachable without crashing the backend.
  - **World & Version**: Reads `level-name` from `server.properties` and server version from `version_history.json`, `version.json`, or `server.properties`.
  - **Players**: Parses `list` output for player count, max capacity, and individual online player name pills.
  - **TPS**: Queries `forge tps`, falls back to `mspt` (converted to TPS), and falls back to `tps` (Paper/Spigot/Bukkit).
- **Protected Remote Actions (`POST /action`)**
  - **Restart server**: Restarts the Minecraft `systemd` service after a confirmation modal.
  - **Reboot Pi**: Safely initiates a Raspberry Pi reboot after a confirmation modal.
  - Authenticated via a shared `X-Action-Secret` header verified with constant-time comparison (`hmac.compare_digest`).
- **Zero-Dependency Responsive Dashboard**
  - Pure HTML, CSS, and JavaScript—no CDNs, frameworks, or external fonts.
  - **Theme Toggle**: Switch between **Dark mode** (default, `#111` / `#1a1a1a`) and **High-Contrast Light mode** for bright/sunlit environments, persisted in `localStorage`.
  - **5-Second Auto-Refresh & Resilience**: Polls `/stats` every 5 seconds and shows a subtle **Connection lost** banner if the backend becomes unreachable.

---

## Project Structure

```text
pi-monitor/
├── README.md                  # Raspberry Pi installation & service guide
├── backend/
│   ├── main.py                # FastAPI server (/stats, /action, static frontend)
│   ├── mc_rcon.py             # RCON client & server metadata/TPS parsers
│   ├── requirements.txt       # Python dependencies
│   └── pi-monitor.service     # systemd unit file
└── frontend/
    ├── index.html             # Semantic dashboard markup & confirmation dialog
    ├── style.css              # Dark & high-contrast light themes + 480x320 layout
    └── app.js                 # Polling, thresholds, theme persistence, actions
```

---

## Color Thresholds

| Metric | Green (Healthy) | Amber (Warning) | Red (Critical) |
| --- | --- | --- | --- |
| **CPU / RAM / Disk** | `< 60%` | `60% – 80%` | `> 80%` |
| **CPU Temperature** | `< 60°C` | `60°C – 75°C` | `> 75°C` |
| **Minecraft TPS** | `≥ 18.0` | `15.0 – 17.9` | `< 15.0` |

---

## Quick Start on Raspberry Pi

> **Prerequisites:** Raspberry Pi OS (Debian-based), Python `3.9+`, and a Minecraft server managed by `systemd`.

### 1. Install Backend Dependencies

Copy `pi-monitor/` onto your Raspberry Pi (for example `/home/pi/pi-monitor`), create a virtual environment, and install dependencies:

```bash
cd ~/pi-monitor
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

### 2. Enable RCON in `server.properties`

Edit your Minecraft server's `server.properties`:

```bash
nano /opt/minecraft/server.properties
```

Enable RCON and set a strong password:

```properties
enable-rcon=true
rcon.port=25575
rcon.password=your_strong_rcon_password
```

Restart your Minecraft service to apply RCON settings:

```bash
sudo systemctl restart minecraft
```

### 3. Configure `/etc/pi-monitor.env`

Create the environment file referenced by `pi-monitor.service`:

```bash
sudo tee /etc/pi-monitor.env > /dev/null <<'EOF'
RCON_HOST=localhost
RCON_PORT=25575
RCON_PASSWORD=your_strong_rcon_password
ACTION_SECRET=change-me-to-a-strong-secret
MC_SERVER_DIR=/opt/minecraft
MC_SERVICE_NAME=minecraft
EOF

sudo chmod 600 /etc/pi-monitor.env
```

Update `const ACTION_SECRET` at the top of `pi-monitor/frontend/app.js` to match `ACTION_SECRET` in `/etc/pi-monitor.env`.

#### Grant Passwordless `sudo` for Server Restart & Reboot

If `pi-monitor` runs as a non-root user (such as `pi`), allow non-interactive `sudo` strictly for restarting the Minecraft service and rebooting:

```bash
echo "$USER ALL=(ALL) NOPASSWD: /bin/systemctl restart minecraft, /bin/systemctl reboot" | sudo tee /etc/sudoers.d/pi-monitor > /dev/null
sudo chmod 440 /etc/sudoers.d/pi-monitor
```

*(Replace `minecraft` with your `MC_SERVICE_NAME` if different.)*

### 4. Enable and Start the `systemd` Service

Install the unit file for your current user and directory, then enable and start it on boot:

```bash
cd ~/pi-monitor
sed -e "s|User=pi|User=$USER|" -e "s|/home/pi/pi-monitor|$PWD|g" backend/pi-monitor.service | sudo tee /etc/systemd/system/pi-monitor.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable pi-monitor
sudo systemctl start pi-monitor
```

Verify the service status:

```bash
sudo systemctl status pi-monitor
```

### 5. Allow Port 8000 in UFW (if enabled)

```bash
sudo ufw status
sudo ufw allow 8000/tcp
```

### 6. Access the Dashboard

Find your Raspberry Pi's local IP address:

```bash
hostname -I
```

Open any browser on your local network and navigate to:

```text
http://<pi-ip>:8000
```

---

## Configuration Reference

| Variable | Default | Description |
| --- | --- | --- |
| `RCON_HOST` | `localhost` | Hostname or IP of the Minecraft RCON interface |
| `RCON_PORT` | `25575` | Minecraft RCON TCP port |
| `RCON_PASSWORD` | `""` | RCON password matching `rcon.password` in `server.properties` |
| `ACTION_SECRET` | `""` | Shared secret required in the `X-Action-Secret` header for `POST /action` |
| `MC_SERVER_DIR` | `""` | Path to Minecraft server directory (reads `server.properties` & `version_history.json`) |
| `MC_SERVICE_NAME` | `minecraft` | `systemd` service unit name restarted by `restart_server` |

---

## API Reference

### `GET /stats`

Returns a JSON snapshot of system metrics and Minecraft server status:

```json
{
  "timestamp": 1733056000,
  "system": {
    "cpu_percent": 38.4,
    "ram": { "used_gb": 3.84, "total_gb": 7.82, "percent": 49.1 },
    "disk": { "used_gb": 22.4, "total_gb": 59.8, "percent": 37.5 },
    "cpu_temp_c": 51.2,
    "network": { "upload_mb_s": 1.24, "download_mb_s": 0.48 },
    "uptime_seconds": 312450
  },
  "minecraft": {
    "online": true,
    "player_count": 2,
    "max_players": 20,
    "players": ["Steve", "Alex"],
    "tps": 19.8,
    "version": "1.20.4",
    "world_name": "world"
  }
}
```

When RCON is unreachable or disabled, the `minecraft` object safely falls back to `"online": false`.

### `POST /action`

Executes a protected administrative command. Requires header `X-Action-Secret: <ACTION_SECRET>`.

Request body:

```json
{
  "action": "restart_server"
}
```

Supported `action` values: `"restart_server"`, `"reboot"`.

---

## Troubleshooting

- **Minecraft shows `Offline` even though the server is running:** Verify `enable-rcon=true` and `rcon.password` in `server.properties`, confirm `RCON_PORT` matches `rcon.port`, and check that the Minecraft service was restarted after editing `server.properties`.
- **TPS displays `--`:** Pure Vanilla servers do not expose `forge tps` or `mspt` over RCON; Paper/Purpur/Fabric (`mspt` / `tps`) and Forge (`forge tps`) are supported automatically.
- **`403 Invalid or missing X-Action-Secret header`:** Ensure `ACTION_SECRET` at the top of `pi-monitor/frontend/app.js` matches `ACTION_SECRET` in `/etc/pi-monitor.env` and restart `pi-monitor` (`sudo systemctl restart pi-monitor`).
- **Action button returns `sudo: a password is required`:** Re-check `/etc/sudoers.d/pi-monitor` and verify the `MC_SERVICE_NAME` matches the service name in the sudoers rule.
