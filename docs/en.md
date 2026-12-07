# Sentiniel — User Guide (English)

## Quick start

Install on Ubuntu/Debian/RHEL as root:

```bash
curl -fsSL https://raw.githubusercontent.com/dSerGout/sentiniel/main/installer.sh | sudo bash
```

For development: `npm install`, copy `.env.example` to `.env`, then run `npm run dev`. Open the displayed panel URL and create the administrator account on first launch.

## Panel tools

- **Overview:** live CPU, RAM, swap, disk, network, load, uptime, hostname and systemd service metrics. Click **Services** for service details.
- **Traffic:** inspect requests, RPS, response codes, suspicious activity and clear the request log. The DDoS banner shows normal/elevated/under-attack state.
- **Security:** enable active defense, configure rate limits and scanner filtering, block/unblock IPs, and manage trusted IP/CIDR whitelist entries. Disable active defense for dry-run monitoring.
- **SSH:** view and update SSH port, root/password login and authentication limits; generate Ed25519 keys; use the integrated terminal. Keep a second SSH session open before changing the SSH port.
- **Files:** browse, upload, download, edit, rename and change permissions (`chmod`). Verify paths before deleting or editing system files.
- **Processes & Ports:** inspect processes, listening ports and PM2 applications. Stop/restart only services you understand.
- **Cron:** add, enable/disable and delete scheduled commands; check last and next execution.
- **Tweaks & Firewall:** tune BBR, TCP Fast Open, swappiness, forwarding and backlog; add/remove UFW TCP/UDP allow, limit or deny rules. Keep SSH access allowed.
- **VPN:** create and remove WireGuard, Xray (VLESS) or Shadowsocks peers; review endpoint, subnet, DNS, handshake and traffic; export client configuration.
- **Backups:** create, restore and delete full, database, web-file or system-config backups. Choose local NVMe, S3 or SFTP storage and configure 6-hour, daily or weekly retention schedules.
- **Server Settings:** manage HTTPS redirect, HSTS, HTTP/2, HTTP/3, TLS certificates, domains, cipher settings, Certbot renewal and OS packages.
- **AI Manager:** configure OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, Ollama or a custom endpoint; test it, submit a task, review proposed shell/file/firewall/VPN/backup actions, approve or reject them, pause/resume and roll back where supported. Never enable auto-apply without reviewing the provider and prompt.

## Security and operations

Use a strong unique admin password, HTTPS, least-privilege accounts and regular verified backups. Keep `.env` private. Sessions are memory-only, passwords use scrypt, and failed logins are rate-limited. Test firewall, SSH and restore changes on a maintenance connection.

## Environment

Important variables: `PORT`, `PANEL_ADMIN_USER`, `PANEL_ADMIN_PASSWORD_HASH`, `PANEL_SESSION_SECRET`, `SSL_CERT_PATH`, and `SSL_KEY_PATH`. Production commands: `npm run build` then `npm start`.