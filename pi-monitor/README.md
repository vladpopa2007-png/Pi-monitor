# Pi Monitor (Raspberry Pi Package)

This folder (`pi-monitor/`) contains the **production Raspberry Pi application**: a lightweight Python backend (`FastAPI` + `psutil` + `mcrcon`) and a zero-dependency web dashboard (`HTML` + `CSS` + `JS`) tuned for both desktop browsers and **480×320** Pi screens.

---

## Features

- **System Stats (`GET /stats`)**: CPU %, RAM used/total, Root Disk (`/`) used/total, CPU temperature (`/sys/class/thermal/thermal_zone0/temp`), **Battery Health & Power** (`/sys/class/power_supply/*`, optional NUT `UPS_NAME`, `psutil.sensors_battery()`, and Raspberry Pi `vcgencmd` undervoltage detection), 1-second diffed Network Upload/Download (`MB/s`), and Uptime.
- **Minecraft Server (`mcrcon`)**: Online/offline indicator, world name & server version, online player count + name pills (`list`), TPS (`forge tps`, `mspt`, or `tps`), and an on-demand **Loopback Ping Test** (`GET /minecraft/ping`).
- **Metrics History (`GET /history`)**: Rolling 120-point chart (~10 minutes) plotting **CPU %**, **CPU Temp (°C)**, and **TPS** with **All / CPU / Temp / TPS** filter buttons.
- **Critical Events & CSV Export (`GET /events`)**: Scrollable feed of restarts, low TPS, overheating, high CPU, low battery, undervoltage, and connection drops with an **Export CSV** download button.
- **Session-Protected Actions (`POST /auth/login`, `POST /action`)**: `ACTION_SECRET` lives only on your Pi in `/etc/pi-monitor.env` (never in `frontend/app.js`). Clicking **Unlock** exchanges the passcode for a temporary in-memory Bearer token restricted to local LAN IPs (`TRUSTED_CIDRS`).
- **Theme & Custom Thresholds**: Dark mode + High-Contrast Light mode and custom CPU/Temp thresholds saved in `localStorage`.

---

## Step-by-Step Installation on Raspberry Pi

### 1. Install Python tools and dependencies

Copy this `pi-monitor/` folder onto your Raspberry Pi at `~/pi-monitor`, then run:

```bash
# Install venv support in case your Raspberry Pi OS image doesn't include it yet
sudo apt update && sudo apt install -y python3-venv python3-pip

cd ~/pi-monitor
python3 -m venv venv
source venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
```

### 2. Enable RCON in Minecraft `server.properties`

Open your Minecraft server's `server.properties` (replace `/opt/minecraft` with your actual Minecraft folder):

```bash
nano /opt/minecraft/server.properties
```

Add or update these lines:

```properties
enable-rcon=true
rcon.port=25575
rcon.password=PUT_YOUR_RCON_PASSWORD_HERE
```

Save and exit `nano`: **`Ctrl + O`**, **`Enter`**, then **`Ctrl + X`**. Restart Minecraft so RCON starts:

```bash
sudo systemctl restart minecraft
```

### 3. Create `/etc/pi-monitor.env`

Change `RCON_PASSWORD`, `ACTION_SECRET`, `MC_SERVER_DIR`, and `MC_SERVICE_NAME` to match your setup before running:

```bash
sudo tee /etc/pi-monitor.env > /dev/null <<'EOF'
RCON_HOST=localhost
RCON_PORT=25575
RCON_PASSWORD=PUT_YOUR_RCON_PASSWORD_HERE
ACTION_SECRET=PUT_YOUR_DASHBOARD_ADMIN_PASSCODE_HERE
MC_SERVER_DIR=/opt/minecraft
MC_SERVICE_NAME=minecraft
TRUSTED_CIDRS=127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7,fe80::/10
SESSION_TTL_SECONDS=3600
EOF

sudo chmod 600 /etc/pi-monitor.env
```

*(Optional)* If you monitor a USB/network UPS with Network UPS Tools (`upsc`), also add a line like `UPS_NAME=myups@localhost` to `/etc/pi-monitor.env`.

### 4. Grant passwordless `sudo` for Restart & Reboot

This lets the **Restart server** and **Reboot Pi** buttons work without a terminal password prompt (replace `minecraft` if your `MC_SERVICE_NAME` is different):

```bash
SYSTEMCTL_BIN=$(command -v systemctl)
echo "$USER ALL=(ALL) NOPASSWD: $SYSTEMCTL_BIN restart minecraft, $SYSTEMCTL_BIN reboot" | sudo tee /etc/sudoers.d/pi-monitor > /dev/null
sudo chmod 440 /etc/sudoers.d/pi-monitor
sudo visudo -cf /etc/sudoers.d/pi-monitor
```

The last command should print `parsed OK`.

### 5. Enable and start the `systemd` service

```bash
cd ~/pi-monitor
sed -e "s|User=pi|User=$USER|" -e "s|/home/pi/pi-monitor|$PWD|g" backend/pi-monitor.service | sudo tee /etc/systemd/system/pi-monitor.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable pi-monitor
sudo systemctl start pi-monitor
sudo systemctl status pi-monitor
```

Verify it says **`active (running)`**, then press **`q`** to exit the status view.

### 6. Open the dashboard in your browser

Find your Pi's IP address:

```bash
hostname -I
```

*(Only if you turned on the `ufw` firewall, run `sudo ufw allow 8000/tcp`. Skip if `ufw` is not installed.)*

Open **`http://<your-pi-ip>:8000`** from any browser on your local network.

---

## Run Automated Backend Tests

Run from inside `~/pi-monitor` (or from the repository root using `pi-monitor/backend` and `pi-monitor/tests`):

```bash
python3 -m py_compile backend/main.py backend/mc_rcon.py
python3 -m unittest discover -s tests -v
```

If `pi-monitor` fails to start later, inspect the last 40 log lines with:

```bash
sudo journalctl -u pi-monitor -n 40 --no-pager
```
