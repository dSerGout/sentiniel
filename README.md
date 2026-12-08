<div align="center">

# Sentiniel

[![GitHub](https://img.shields.io/github/stars/dSerGout/sentiniel?style=for-the-badge&logo=github&logoColor=white)](https://github.com/dSerGout/sentiniel)
[![GitHub Forks](https://img.shields.io/github/forks/dSerGout/sentiniel?style=for-the-badge&logo=github&logoColor=white)](https://github.com/dSerGout/sentiniel/fork)
[![GitHub Watchers](https://img.shields.io/github/watches/dSerGout/sentiniel?style=for-the-badge&logo=github&logoColor=white)](https://github.com/dSerGout/sentiniel/watch)

<link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220%200%20100%20100%22><text y=%22.9em%22 font-size=%2290%22>🛡️</text></svg>" type="image/svg+xml">

Self-hosted Linux VPS control panel: real-time telemetry, DDoS/intrusion shield, AI server manager, SSH terminal, firewall/VPN control, SSL/TLS and automated backups.

🌐 **Language / Язык:** [🇬🇧 English](#-english) · [🇷🇺 Русский](#-русский) · [📘 English guide](docs/en.md) · [📘 Русская инструкция](docs/ru.md)

</div>

---

<a id="-english"></a>

## 🇬🇧 English

### Overview

**Sentiniel** is a self-hosted Linux server management panel built with React, TypeScript, Tailwind CSS, and Express. Designed with a clean light-primary / dark-secondary interface and full English & Russian localization, it gives administrators real-time observability and direct operational control over Ubuntu/Debian/RHEL servers.

### Key Capabilities

- **Real-Time Telemetry Dashboard** — Live CPU, load average, RAM/Swap, disk I/O, network throughput, and systemd service health charts.
- **Active DDoS & Intrusion Shield** — Incoming request stream monitor, automatic scanner/injection detection, rate limiting, whitelist/blacklist management, and auth auto-banning.
- **AI Server Manager** — Connect OpenAI, DeepSeek, OpenRouter, Anthropic, Google Gemini, or local Ollama APIs with SSE streaming, dynamic server-context system prompts, auto-apply or manual step approval, pause/resume task controls, and one-click action rollback.
- **SSH Terminal & Unified File Explorer** — Integrated terminal command execution, file/folder browser, editor, permissions (`chmod`), rename, and upload.
- **Firewall, Kernel & VPN Control** — Interactive UFW port rules, `sysctl` TCP BBR/Fast Open tuning, and WireGuard / Xray / Shadowsocks peer provisioning with `.conf` export.
- **SSL/TLS, APT, Processes & Cron** — Manage HTTPS/Nginx configs, SSL certificates, OS package upgrades, running processes/ports, PM2 apps, Cron jobs, and scheduled NVMe/S3/SFTP backups.

### Security Architecture

- **Strong Password Hashing (`scrypt`)**: Admin credentials are salted with 16 random bytes and derived using `crypto.scryptSync` (`N=16384, r=8, p=1`), compared exclusively via `crypto.timingSafeEqual`.
- **Challenge-Response Login & Brute-Force Lockout**: Every login binds a single-use, IP-scoped nonce (`/api/vps/auth/challenge`). Five failed attempts trigger a 15-minute IP lockout (`429 Retry-After`); 8+ failed attempts automatically ban the offending IP in Sentiniel's blacklist.
- **In-Memory Signed Sessions**: Sessions use HMAC-SHA256 signed `Authorization: Bearer` tokens (`12h` TTL, User-Agent binding) kept strictly in browser memory — zero `localStorage` or `sessionStorage` token storage. Password rotation revokes all other sessions.
- **Injection & Port Scan Shield**: Strict payload validation blocks prototype pollution (`__proto__`, `constructor`), null bytes, Mongo/operator keys, and SQL/XSS injection patterns across API bodies and query strings, while unauthenticated `/api/vps/*` calls immediately fail closed with `401`.

### One-Command VPS Installation (`installer.sh`)

Or run non-interactively with environment variables:

```bash
curl -fsSL https://raw.githubusercontent.com/dSerGout/sentiniel/main/installer.sh | sudo bash -s -- --non-interactive   PANEL_PORT=5000   INSTALL_DIR=/opt/vps-sentinel   SSL_MODE=1   ADMIN_USER=admin   ADMIN_PASS='YourStrongPassword123!'
```

Available installer flags:

| Flag | Description |
| :--- | :--- |
| `--non-interactive` or `-y` | Skip all interactive prompts (auto mode for `curl \| bash`) |
| `--skip-build` | Skip `npm run build` (useful if `dist/` already exists or for faster re-install) |
| `--lang=ru` or `--lang=en` | Force installer language |

Environment variables:

| Variable | Description | Default |
| :--- | :--- | :--- |
| `SKIP_BUILD=1` | Skip the production build step | `0` |
| `REPO_URL` | Git repository URL to clone | `https://github.com/dSerGout/sentiniel.git` |
| `INSTALL_DIR` | Target installation directory | `/opt/vps-sentinel` |
| `PANEL_PORT` | Web panel TCP port | `5000` |
| `SSL_MODE` | `1`=auto cert, `2`=custom cert, `3`=HTTP only | `1` |
| `ADMIN_USER` | Administrator username | `admin` |
| `ADMIN_PASS` | Administrator password (min 8 chars) | Auto-generated (non-interactive) |

The interactive installer (`EN` / `RU`) will:

1. Install Node.js 22 LTS, PM2, `openssl`, `ufw`, and `certbot` if missing.
2. Prompt for installation directory (default `/opt/vps-sentinel`) and panel TCP port (default `5000`).
3. Configure HTTPS/TLS:
   - Auto-issue a certificate for your server IP or domain (via Certbot ACME, with automatic 365-day ECDSA P-256 SAN fallback), **or**
   - Bind paths to your own `fullchain.pem` and `privkey.pem` (verified for key-pair match).
   - Or run HTTPS-disabled (HTTP only, for use behind a trusted reverse proxy).
4. Create your administrator username and password (**minimum 8 characters**, stored strictly as a `scrypt` hash inside `0600` `.env`).
   - In **non-interactive mode** (`curl | bash` without a TTY), a random 12-character alphanumeric password is auto-generated and printed at the end. Save it — it will not be shown again.
5. Build the production bundle, open the panel port in UFW, and register the `vps-sentinel` service in PM2 for automatic startup on reboot.

> **One-command installation** (`curl ... | sudo bash`) runs fully automatically: repo is cloned from `https://github.com/dSerGout/sentiniel.git`, port `5000` is used, SSL is auto-obtained for the detected IP, and a random admin password is generated.

### Manual Step-by-Step Installation

If you prefer to run the installer manually with full interaction:

```bash
curl -fsSL https://raw.githubusercontent.com/dSerGout/sentiniel/main/installer.sh -o /tmp/installer.sh
sudo bash /tmp/installer.sh
```

You will be prompted for:
- Installation directory (default `/opt/vps-sentinel`)
- Panel port (default `5000`)
- SSL/TLS mode (auto Let's Encrypt / custom cert / HTTP only)
- Admin username (default `admin`) and password (minimum 8 characters)
### Manual Development / Setup

```bash
npm install
cp .env.example .env
# Edit .env (PORT, PANEL_ADMIN_USER, PANEL_ADMIN_PASSWORD, PANEL_SESSION_SECRET, SSL_CERT_PATH, SSL_KEY_PATH)
npm run dev       # Development server
npm run build     # Production Vite + server bundle
npm start         # Run production server (dist/server.cjs)
```

> **First-Run Claim Flow:** If `PANEL_ADMIN_USER` / `PANEL_ADMIN_PASSWORD_HASH` are left unset in `.env`, opening the web panel for the first time presents an onboarding screen to create your initial administrator account securely from the UI.

### Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `PORT` | HTTP/HTTPS port for the web panel | `3000` (set `5000` via installer) |
| `PANEL_ADMIN_USER` | Administrator username | Set on first run / installer |
| `PANEL_ADMIN_PASSWORD_HASH` | Recommended `scrypt$salt$hash` credential | Generated by `installer.sh` |
| `PANEL_ADMIN_PASSWORD` | Optional plain password bootstrap (only if hash unset) | Empty |
| `PANEL_SESSION_SECRET` | Random 32+ byte hex secret for HMAC session signing | Auto-generated if unset |
| `SSL_CERT_PATH` | Path to TLS `fullchain.pem` certificate | Optional (HTTPS when set) |
| `SSL_KEY_PATH` | Path to TLS `privkey.pem` private key | Optional (HTTPS when set) |

---

<a id="-русский"></a>

## 🇷🇺 Русский

### Описание

**Sentiniel** — это автономная панель управления Linux VPS на базе React, TypeScript, Tailwind CSS и Express. Панель выполнена в современном светлом интерфейсе с дополнительной тёмной темой, полной поддержкой русского и английского языков, мониторингом в реальном времени и встроенной защитой периметра.

### Основные возможности

- **Телеметрия в реальном времени** — живые графики CPU, Load Average, RAM/Swap, диска, сетевого трафика и статуса системных служб.
- **Активная DDoS-защита и фильтрация периметра** — лента входящих запросов, автоматическое обнаружение сканеров и инъекций, Rate Limiting, управление белым и чёрным списками IP.
- **ИИ-менеджер сервера** — подключение OpenAI, DeepSeek, OpenRouter, Anthropic, Google Gemini или локальной Ollama с потоковым выводом (SSE), динамическим системным промтом с контекстом сервера, автоприменением или ручным подтверждением шагов, паузой/перезапуском задач и откатом изменений.
- **SSH-терминал и файловый проводник** — выполнение команд, просмотр и редактирование файлов, изменение прав (`chmod`), переименование и загрузка на сервер.
- **Фаервол UFW, ядро Linux и VPN** — управление портами UFW, тюнинг `sysctl` (TCP BBR, Fast Open, swappiness), создание VPN-клиентов WireGuard / Xray / Shadowsocks и экспорт `.conf`.
- **SSL/TLS, пакеты APT, процессы и Cron** — управление конфигурацией Nginx/HTTPS, сертификатами, обновлениями APT, процессами/портами, PM2, планировщиком Cron и резервным копированием.

### Архитектура безопасности

- **Криптографическое хэширование паролей (`scrypt`)**: пароли хранятся исключительно с 16-байтной солью в формате `scrypt` (`N=16384, r=8, p=1`) и проверяются через `crypto.timingSafeEqual` с защитой от timing-атак.
- **Challenge-аутентификация и защита от брутфорса**: каждый вход использует одноразовый nonce (`/api/vps/auth/challenge`), привязанный к IP. После 5 неверных попыток IP блокируется на 15 минут (`429 Retry-After`), а после 8+ попыток автоматически попадает в чёрный список Sentiniel.
- **Сессии только в памяти (In-Memory Bearer)**: токены подписываются HMAC-SHA256 (`12 ч`, привязка к User-Agent) и хранятся только в оперативной памяти браузера — без записи в `localStorage` или `sessionStorage`. При смене пароля все чужие сессии аннулируются.
- **Щит от инъекций и сканирования порта**: фильтрация Prototype Pollution (`__proto__`, `constructor`), null-байтов, операторных ключей и паттернов SQL/XSS-инъекций во всех запросах; любые неавторизованные вызовы `/api/vps/*` отклоняются со статусом `401`.

### Быстрая установка на VPS (`installer.sh`)

Интерактивный установщик (`RU` / `EN`) выполнит следующие шаги:

```bash
curl -fsSL https://raw.githubusercontent.com/dSerGout/sentiniel/main/installer.sh | sudo bash -s -- --non-interactive   PANEL_PORT=5000   INSTALL_DIR=/opt/vps-sentinel   SSL_MODE=1   ADMIN_USER=admin   ADMIN_PASS='YourStrongPassword123!'
```

Интерактивный установщик (`RU` / `EN`) выполнит следующие шаги:

1. Проверит и установит Node.js 22 LTS, PM2, `openssl`, `ufw` и `certbot`.
2. Запросит директорию установки (по умолчанию `/opt/vps-sentinel`) и порт панели (по умолчанию `5000`).
3. Настроит SSL/TLS сертификат:
   - Автоматический выпуск для IP-адреса или домена (через Certbot ACME либо резервный ECDSA P-256 SAN-сертификат на 365 дней), **или**
   - Подключение ваших файлов `fullchain.pem` и `privkey.pem` (с проверкой соответствия ключа и сертификата).
   - Или HTTP без HTTPS (для работы за доверенным обратным прокси).
4. Установит логин и пароль администратора (**минимум 8 символов**, в `.env` сохраняется только `scrypt`-хэш с правами `0600`).
   - В **неинтерактивном режиме** (`curl | bash` без терминала) пароль генерируется случайным (12 символов, буквы и цифры) и выводится в конце установки. Сохраните его — он не будет показан повторно.
5. Выполнит сборку проекта, откроет выбранный порт в UFW и запустит службу `vps-sentinel` через PM2 с автозапуском.

> **Однострочная установка** (`curl ... | sudo bash`) работает полностью автоматически: клонируется репозиторий `https://github.com/dSerGout/sentiniel.git`, используется порт `5000`, SSL выпускается автоматически для обнаруженного IP, пароль админа генерируется случайно.

### Пошаговая ручная установка

Если вы предпочитаете запустить установщик вручную с полным интерактивом:

```bash
curl -fsSL https://raw.githubusercontent.com/dSerGout/sentiniel/main/installer.sh -o /tmp/installer.sh
sudo bash /tmp/installer.sh
```

Вам будет предложено ввести:
- Директорию установки (по умолчанию `/opt/vps-sentinel`)
- Порт панели (по умолчанию `5000`)
- Режим SSL/TLS (авто Let's Encrypt / свой сертификат / только HTTP)
- Логин администратора (по умолчанию `admin`) и пароль (минимум 8 символов)
### Ручной запуск для разработки

```bash
npm install
cp .env.example .env
# Заполните .env (PORT, PANEL_ADMIN_USER, PANEL_ADMIN_PASSWORD, PANEL_SESSION_SECRET, SSL_CERT_PATH, SSL_KEY_PATH)
npm run dev       # Режим разработки
npm run build     # Сборка production-бандла
npm start         # Запуск собранного сервера (dist/server.cjs)
```

> **Первичная настройка через браузер:** если в `.env` не заданы учётные данные администратора, при первом открытии панели появится экран безопасного создания учётной записи администратора.

### Переменные окружения

| Переменная | Назначение | Значение по умолчанию |
| :--- | :--- | :--- |
| `PORT` | Порт HTTP/HTTPS веб-панели | `3000` (в инсталлере `5000`) |
| `PANEL_ADMIN_USER` | Логин администратора | Задаётся при установке / первом входе |
| `PANEL_ADMIN_PASSWORD_HASH` | `scrypt$salt$hash` пароль администратора | Генерируется в `installer.sh` |
| `PANEL_ADMIN_PASSWORD` | Опциональный стартовый пароль (если не задан хэш) | Пусто |
| `PANEL_SESSION_SECRET` | Секрет (64 hex-символа) для подписи HMAC-токенов | Автогенерация при старте |
| `SSL_CERT_PATH` | Путь к SSL-сертификату `fullchain.pem` | Опционально (включает HTTPS) |
| `SSL_KEY_PATH` | Путь к приватному ключу `privkey.pem` | Опционально (включает HTTPS) |
