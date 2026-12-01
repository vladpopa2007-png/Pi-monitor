# Pi Monitor (Raspberry Pi Package)

Lightweight Raspberry Pi system and Minecraft server remote monitoring dashboard built with **FastAPI**, **`psutil`**, **`mcrcon`**, and **vanilla HTML/CSS/JS**. Designed for Raspberry Pi OS and tuned for both desktop browsers and **480×320** Pi displays.

## Features

- **System Telemetry (`GET /stats`)**: CPU %, RAM used/total & %, root disk (`/`) used/total & %, CPU temperature (`/sys/class/thermal/thermal_zone0/temp`), 1-second diffed network upload/download (`MB/s`), and uptime.
- **Minecraft Server Telemetry (`mcrcon`)**: Online/offline indicator, world name & server version (`server.properties` / `version_history.json`), online player count + name pills (`list`), and TPS (`forge tps`, `mspt`, or `tps` with graceful fallback).
- **Historical Metrics (`GET /history`)**: Rolling 120-point chart plotting **CPU %**, **CPU Temp (°C)**, and **TPS (0–20)** with **All / CPU / Temp / TPS** filters and peak/min summaries.
- **Session-Authenticated Remote Actions (`POST /auth/login`, `POST /action`)**: `ACTION_SECRET` remains exclusively on the backend in `/etc/pi-monitor.env`. Unlocking in the dashboard exchanges the passcode for a short-lived Bearer token stored only in browser memory and restricted to `TRUSTED_CIDRS`.
- **Theme Toggle & Alert Thresholds**: Dark mode and High-Contrast Light mode plus customizable CPU/Temp thresholds persisted in `localStorage`.

## 1. Install Dependencies

```bash
cd ~/pi-monitor
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

## 2. Enable RCON in `server.properties`

```properties
enable-rcon=true
rcon.port=25575
rcon.password=your_strong_rcon_password
```

```bash
sudo systemctl restart minecraft
```

## 3. Create `/etc/pi-monitor.env`

Keep `ACTION_SECRET` exclusively on the Raspberry Pi—never place secrets in `frontend/app.js`:

```bash
sudo tee /etc/pi-monitor.env > /dev/null <<'EOF'
RCON_HOST=localhost
RCON_PORT=25575
RCON_PASSWORD=your_strong_rcon_password
ACTION_SECRET=replace-with-strong-admin-passcode
MC_SERVER_DIR=/opt/minecraft
MC_SERVICE_NAME=minecraft
TRUSTED_CIDRS=127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7,fe80::/10
SESSION_TTL_SECONDS=3600
EOF

sudo chmod 600 /etc/pi-monitor.env
```

Grant passwordless `sudo` strictly for restarting Minecraft and rebooting:

```bash
echo "$USER ALL=(ALL) NOPASSWD: /bin/systemctl restart minecraft, /bin/systemctl reboot" | sudo tee /etc/sudoers.d/pi-monitor > /dev/null
sudo chmod 440 /etc/sudoers.d/pi-monitor
```

## 4. Enable and Start the `systemd` Service

```bash
cd ~/pi-monitor
sed -e "s|User=pi|User=$USER|" -e "s|/home/pi/pi-monitor|$PWD|g" backend/pi-monitor.service | sudo tee /etc/systemd/system/pi-monitor.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable pi-monitor
sudo systemctl start pi-monitor
sudo systemctl status pi-monitor
```

## 5. Run Automated Backend Tests

```bash
python3 -m py_compile backend/main.py backend/mc_rcon.py
python3 -m unittest discover -s tests -v
```
