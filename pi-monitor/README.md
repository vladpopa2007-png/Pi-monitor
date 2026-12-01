# Pi Monitor

A lightweight Raspberry Pi system and Minecraft server remote monitoring dashboard built with **FastAPI**, **`psutil`**, **`mcrcon`**, and **vanilla HTML/CSS/JS**. Designed for Raspberry Pi OS (Debian-based) and tuned for both desktop browsers and compact **480×320** Pi displays.

## Features

- **System Telemetry (`GET /stats`)**: CPU %, RAM used/total & %, root disk (`/`) used/total & %, CPU temperature (`/sys/class/thermal/thermal_zone0/temp`), 1-second diffed network upload/download (`MB/s`), and uptime.
- **Minecraft Server Telemetry (`mcrcon`)**: Online/offline indicator, world name & server version (`server.properties` / `version_history.json`), online player count + name pills (`list`), and TPS (`forge tps`, `mspt`, or `tps` with graceful fallback).
- **Protected Actions (`POST /action`)**: Confirmation-gated **Restart server** and **Reboot Pi** buttons authenticated with `X-Action-Secret`.
- **Theme Toggle & Compact Layout**: Switch between **Dark mode** (default) and **High-Contrast Light mode** (saved in `localStorage`) with full support for 480×320 Pi screens and zero external dependencies.

## Color Thresholds

| Metric | Green | Amber | Red |
| --- | --- | --- | --- |
| **CPU / RAM / Disk** | `< 60%` | `60% – 80%` | `> 80%` |
| **CPU Temperature** | `< 60°C` | `60°C – 75°C` | `> 75°C` |
| **Minecraft TPS** | `≥ 18.0` | `15.0 – 17.9` | `< 15.0` |

## 1. Install Dependencies

Clone or copy the `pi-monitor/` directory onto your Raspberry Pi (for example `/home/pi/pi-monitor`), then create a Python virtual environment and install the backend dependencies:

```bash
cd ~/pi-monitor
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

## 2. Enable RCON in `server.properties`

Open your Minecraft server's `server.properties` file:

```bash
nano /opt/minecraft/server.properties
```

Ensure the following properties are set (use a strong password):

```properties
enable-rcon=true
rcon.port=25575
rcon.password=your_strong_rcon_password
```

Save and restart your Minecraft server so RCON takes effect:

```bash
sudo systemctl restart minecraft
```

## 3. Create `/etc/pi-monitor.env`

Create the environment file used by the systemd service:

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

Update `ACTION_SECRET` at the top of `frontend/app.js` to match the `ACTION_SECRET` value in `/etc/pi-monitor.env`.

### Allow `Restart server` and `Reboot Pi` without a sudo password prompt

If the service runs as a non-root user (such as `pi`), grant passwordless `sudo` access strictly for restarting the Minecraft service and rebooting:

```bash
echo "$USER ALL=(ALL) NOPASSWD: /bin/systemctl restart minecraft, /bin/systemctl reboot" | sudo tee /etc/sudoers.d/pi-monitor > /dev/null
sudo chmod 440 /etc/sudoers.d/pi-monitor
```

*(If your `MC_SERVICE_NAME` is different from `minecraft`, replace `minecraft` above with your service name.)*

## 4. Enable and Start the `systemd` Service

Install `pi-monitor.service` configured for your current user and directory, then enable and start it:

```bash
cd ~/pi-monitor
sed -e "s|User=pi|User=$USER|" -e "s|/home/pi/pi-monitor|$PWD|g" backend/pi-monitor.service | sudo tee /etc/systemd/system/pi-monitor.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable pi-monitor
sudo systemctl start pi-monitor
```

Check that the service is running cleanly:

```bash
sudo systemctl status pi-monitor
```

## 5. Open Port 8000 in UFW (if UFW is enabled)

Check if UFW is active and allow port `8000` on your local network:

```bash
sudo ufw status
sudo ufw allow 8000/tcp
```

## 6. Find the Pi's Local IP and Open the Dashboard

Find your Raspberry Pi's local IP address:

```bash
hostname -I
```

Open a browser on any device on your local network and visit:

```text
http://<pi-ip>:8000
```

## Environment Variables & API

| Variable | Default | Description |
| --- | --- | --- |
| `RCON_HOST` | `localhost` | Minecraft RCON host |
| `RCON_PORT` | `25575` | Minecraft RCON port |
| `RCON_PASSWORD` | `""` | RCON password from `server.properties` |
| `ACTION_SECRET` | `""` | Shared secret checked via `X-Action-Secret` on `POST /action` |
| `MC_SERVER_DIR` | `""` | Path to Minecraft server directory |
| `MC_SERVICE_NAME` | `minecraft` | `systemd` service name for the Minecraft server |

- `GET /stats`: Returns system metrics and Minecraft status (`{"online": false}` if RCON is unavailable).
- `POST /action`: Accepts `{"action": "restart_server"}` or `{"action": "reboot"}` with header `X-Action-Secret`.
