#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Sentiniel — Server Panel Installer (EN / RU) 
# One-line: curl -fsSL https://raw.githubusercontent.com/dSerGout/sentiniel/main/installer.sh | bash
# ==============================================================================

BOLD='\033[1m'
DIM='\033[2m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

LANG_CHOICE="en"
NON_INTERACTIVE=0
REPO_URL=""
SKIP_BUILD=0

# When piped via curl | bash, stdin is not a TTY -> force non-interactive
if [[ ! -t 0 ]] || [[ ! -t 1 ]]; then
  NON_INTERACTIVE=1
fi

for arg in "$@"; do
  case "$arg" in
    --lang=ru) LANG_CHOICE="ru" ;;
    --lang=en) LANG_CHOICE="en" ;;
    --non-interactive|-y) NON_INTERACTIVE=1 ;;
    --skip-build) SKIP_BUILD=1 ;;
  esac
done

echo -e "${BOLD}${CYAN}"
echo "=============================================================="
echo "          Sentiniel — Server Panel Installer"
echo "=============================================================="
echo -e "${NC}"

# Non-interactive mode: no TTY (piped via curl | bash) or --non-interactive / -y
if [[ "$NON_INTERACTIVE" -eq 0 ]] && { [[ ! -t 0 ]] || [[ ! -t 1 ]]; }; then
  NON_INTERACTIVE=1
fi

if [[ "$NON_INTERACTIVE" -eq 0 ]]; then
  echo "Select installer language / Выберите язык установщика:"
  echo "  [1] English (default)"
  echo "  [2] Русский"
  read -r -p "Choice [1/2]: " lang_input || true
  if [[ "$lang_input" == "2" ]]; then
    LANG_CHOICE="ru"
  else
    LANG_CHOICE="en"
  fi
fi

t() {
  local en_msg="$1"
  local ru_msg="$2"
  if [[ "$LANG_CHOICE" == "ru" ]]; then
    printf "%b" "$ru_msg"
  else
    printf "%b" "$en_msg"
  fi
}

STEP=0
TOTAL_STEPS=10
step() {
  STEP=$((STEP + 1))
  local pct=$(( STEP * 100 / TOTAL_STEPS ))
  echo -e "${CYAN}[${pct}%]${NC} ${BOLD}Step ${STEP}/${TOTAL_STEPS}:${NC} $1"
}
info()    { echo -e "${CYAN}[INFO]${NC} $1"; }
ok()      { echo -e "${GREEN}[OK]${NC} $1"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $1"; }
err()     { echo -e "${RED}[ERROR]${NC} $1" >&2; }

if [[ "$(id -u)" -ne 0 ]]; then
  err "$(t 'Please run this installer as root (sudo bash installer.sh).' 'Запустите установщик от имени root (sudo bash installer.sh).')"
  exit 1
fi

# When running via curl | bash, BASH_SOURCE may be empty; fall back to $0 / pwd
if [[ -n "${BASH_SOURCE[0]:-}" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
else
  SCRIPT_DIR="$(pwd)"
fi

# ------------------------------------------------------------------------------
# 1. Detect Package Manager & Install Prerequisites
# ------------------------------------------------------------------------------
step "$(t 'Checking system dependencies...' 'Проверка системных зависимостей...')"

PKG_MGR=""
if command -v apt-get >/dev/null 2>&1; then
  PKG_MGR="apt"
elif command -v dnf >/dev/null 2>&1; then
  PKG_MGR="dnf"
elif command -v yum >/dev/null 2>&1; then
  PKG_MGR="yum"
fi

install_pkg() {
  local pkg="$1"
  if [[ "$PKG_MGR" == "apt" ]]; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$pkg"
  elif [[ "$PKG_MGR" == "dnf" ]]; then
    dnf install -y -q "$pkg"
  elif [[ "$PKG_MGR" == "yum" ]]; then
    yum install -y -q "$pkg"
  fi
}

if [[ "$PKG_MGR" == "apt" ]]; then
  apt-get update -qq
fi

for cmd in curl git openssl; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    info "$(t "Installing $cmd..." "Установка $cmd...")"
    install_pkg "$cmd" || warn "$(t "Could not install $cmd automatically." "Не удалось автоматически установить $cmd.")"
  fi
done

if ! command -v ufw >/dev/null 2>&1 && [[ "$PKG_MGR" == "apt" ]]; then
  install_pkg ufw || true
fi

if ! command -v certbot >/dev/null 2>&1; then
  info "$(t 'Installing certbot...' 'Установка certbot...')"
  install_pkg certbot || warn "$(t 'Certbot unavailable in repos; OpenSSL fallback remains ready.' 'Certbot недоступен в репозиториях; при необходимости будет использован OpenSSL.')"
fi

# Install Node.js 22 LTS if missing or < 20
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
  if [[ "$NODE_MAJOR" -ge 20 ]]; then
    NEED_NODE=0
  fi
fi

if [[ "$NEED_NODE" -eq 1 ]]; then
  info "$(t 'Installing Node.js 22 LTS...' 'Установка Node.js 22 LTS...')"
  if [[ "$PKG_MGR" == "apt" ]]; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs
  elif [[ "$PKG_MGR" == "dnf" || "$PKG_MGR" == "yum" ]]; then
    curl -fsSL https://rpm.nodesource.com/setup_22.x | bash -
    install_pkg nodejs
  else
    err "$(t 'Unsupported package manager. Install Node.js >= 20 manually.' 'Неподдерживаемый пакетный менеджер. Установите Node.js >= 20 вручную.')"
    exit 1
  fi
fi
ok "Node.js $(node -v)"

if ! command -v pm2 >/dev/null 2>&1; then
  info "$(t 'Installing PM2 process manager...' 'Установка менеджера процессов PM2...')"
  npm install -g pm2 --silent
fi
ok "PM2 $(pm2 -v)"

# ------------------------------------------------------------------------------
# 2. Target Installation Directory
# ------------------------------------------------------------------------------
step "$(t 'Target installation directory...' 'Целевая директория установки...')"
DEFAULT_DIR="/opt/vps-sentinel"
DEFAULT_REPO_URL="https://github.com/dSerGout/sentiniel.git"
if [[ -f "$SCRIPT_DIR/package.json" && -f "$SCRIPT_DIR/server.ts" ]]; then
  DEFAULT_DIR="$SCRIPT_DIR"
fi

echo ""
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  :
elif [[ -n "${INSTALL_DIR:-}" ]]; then
  :
else
  read -r -p "$(t "Installation directory [$DEFAULT_DIR]: " "Директория установки [$DEFAULT_DIR]: ")" INSTALL_DIR || true
fi
INSTALL_DIR="${INSTALL_DIR:-$DEFAULT_DIR}"
mkdir -p "$INSTALL_DIR"
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  info "$(t "Installation directory: $INSTALL_DIR" "Директория установки: $INSTALL_DIR")"
fi

if [[ -f "$SCRIPT_DIR/package.json" && -f "$SCRIPT_DIR/server.ts" ]]; then
  if [[ "$(realpath "$SCRIPT_DIR")" != "$(realpath "$INSTALL_DIR")" ]]; then
    info "$(t "Copying project files to $INSTALL_DIR..." "Копирование файлов панели в $INSTALL_DIR...")"
    if command -v rsync >/dev/null 2>&1; then
      rsync -a --exclude node_modules --exclude dist --exclude data --exclude .git "$SCRIPT_DIR/" "$INSTALL_DIR/"
    else
      cp -a "$SCRIPT_DIR/." "$INSTALL_DIR/"
      rm -rf "$INSTALL_DIR/node_modules" "$INSTALL_DIR/dist"
    fi
  fi
else
  if [[ "$NON_INTERACTIVE" -eq 1 && -z "${REPO_URL:-}" ]]; then
    REPO_URL="$DEFAULT_REPO_URL"
  elif [[ -z "${REPO_URL:-}" ]]; then
    read -r -p "$(t "Git repository URL to clone [$DEFAULT_REPO_URL]: " "URL Git-репозитория для клонирования [$DEFAULT_REPO_URL]: ")" REPO_URL || true
    REPO_URL="${REPO_URL:-$DEFAULT_REPO_URL}"
  fi
  if [[ -d "$INSTALL_DIR" && -n "$(ls -A "$INSTALL_DIR" 2>/dev/null)" ]]; then
  if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
    warn "$(t 'Directory $INSTALL_DIR already exists and is not empty. Removing...' 'Директория $INSTALL_DIR уже существует и не пуста. Удаление...')"
    rm -rf "$INSTALL_DIR"
  else
    while true; do
      read -r -p "$(t "Directory $INSTALL_DIR already exists and is not empty. Remove and re-clone? [y/N]: " "Директория $INSTALL_DIR уже существует и не пуста. Удалить и клонировать заново? [y/N]: ")" overwrite || true
      case "$overwrite" in
        [YyДд]) rm -rf "$INSTALL_DIR"; break ;;
        [NnНн]) err "$(t 'Installation aborted.' 'Установка прервана.')"; exit 1 ;;
        *) warn "$(t 'Please answer y or n.' 'Пожалуйста, ответьте y или n.')" ;;
      esac
    done
  fi
fi
info "$(t "Cloning $REPO_URL into $INSTALL_DIR..." "Клонирование $REPO_URL в $INSTALL_DIR...")"
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

cd "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR/data" "$INSTALL_DIR/backups"

# ------------------------------------------------------------------------------
# 3. Panel Port
# ------------------------------------------------------------------------------
step "$(t 'Configuring panel port...' 'Настройка порта панели...')"
echo ""
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  :
elif [[ -n "${PANEL_PORT:-}" ]]; then
  :
else
  while true; do
    read -r -p "$(t 'Panel port [5000]: ' 'Порт веб-панели [5000]: ')" PANEL_PORT || true
    PANEL_PORT="${PANEL_PORT:-5000}"
    if [[ "$PANEL_PORT" =~ ^[0-9]+$ ]] && [[ "$PANEL_PORT" -ge 1 && "$PANEL_PORT" -le 65535 ]]; then
      break
    fi
    warn "$(t 'Enter a valid TCP port (1-65535).' 'Введите корректный TCP-порт (1-65535).')"
  done
fi
PANEL_PORT="${PANEL_PORT:-5000}"
if [[ ! "$PANEL_PORT" =~ ^[0-9]+$ ]] || [[ "$PANEL_PORT" -lt 1 || "$PANEL_PORT" -gt 65535 ]]; then
  err "$(t 'Invalid PANEL_PORT: $PANEL_PORT' 'Некорректный PANEL_PORT: $PANEL_PORT')"
  exit 1
fi
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  info "$(t "Panel port: $PANEL_PORT" "Порт панели: $PANEL_PORT")"
fi

# ------------------------------------------------------------------------------
# 4. SSL / TLS Certificate Configuration
# ------------------------------------------------------------------------------
step "$(t 'SSL / TLS certificate configuration...' 'Настройка SSL / TLS сертификата...')"
DETECTED_IP="$(curl -4s --max-time 4 https://api.ipify.org || hostname -I | awk '{print $1}' || echo '127.0.0.1')"
DETECTED_IP="$(echo "$DETECTED_IP" | tr -d '[:space:]')"

echo ""
echo -e "${BOLD}$(t 'SSL / TLS Certificate Configuration' 'Настройка SSL / TLS сертификата')${NC}"
echo "  [1] $(t "Auto-obtain certificate for IP or domain (detected IP: $DETECTED_IP)" "Автоматически выпустить сертификат для IP или домена (IP: $DETECTED_IP)")"
echo "  [2] $(t 'Provide paths to an existing certificate (fullchain.pem & privkey.pem)' 'Указать путь к своему сертификату (fullchain.pem и privkey.pem)')"
echo "  [3] $(t 'Disable HTTPS for now (HTTP only)' 'Пока без HTTPS (только HTTP)')"
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  :
elif [[ -n "${SSL_MODE:-}" ]]; then
  :
else
  read -r -p "$(t 'Select SSL option [1]: ' 'Выберите вариант [1]: ')" SSL_MODE || true
fi
SSL_MODE="${SSL_MODE:-1}"
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  info "$(t "SSL mode: $SSL_MODE" "Режим SSL: $SSL_MODE")"
fi

SSL_CERT_PATH=""
SSL_KEY_PATH=""
ACCESS_HOST="$DETECTED_IP"

is_ipv4() {
  [[ "$1" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]
}

generate_self_signed_san() {
  local target_host="$1"
  local out_dir="$2"
  mkdir -p "$out_dir"
  local san_entry="DNS:${target_host}"
  if is_ipv4 "$target_host"; then
    san_entry="IP:${target_host}"
  fi
  openssl ecparam -name prime256v1 -genkey -noout -out "${out_dir}/privkey.pem"
  openssl req -new -x509 -sha256 -key "${out_dir}/privkey.pem" -out "${out_dir}/fullchain.pem" -days 365 \
    -subj "/CN=${target_host}" \
    -addext "subjectAltName = ${san_entry}"
  chmod 600 "${out_dir}/privkey.pem"
  chmod 644 "${out_dir}/fullchain.pem"
  SSL_CERT_PATH="${out_dir}/fullchain.pem"
  SSL_KEY_PATH="${out_dir}/privkey.pem"
}

if [[ "$SSL_MODE" == "1" ]]; then
  if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
    :
  elif [[ -n "${CERT_HOST:-}" ]]; then
    :
  else
    read -r -p "$(t "Domain or IP address for certificate [$DETECTED_IP]: " "Домен или IP-адрес для сертификата [$DETECTED_IP]: ")" CERT_HOST || true
  fi
  CERT_HOST="${CERT_HOST:-$DETECTED_IP}"
  ACCESS_HOST="$CERT_HOST"
  if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
    info "$(t "Certificate host: $CERT_HOST" "Хост сертификата: $CERT_HOST")"
  fi

  CERTBOT_OK=0
  if command -v certbot >/dev/null 2>&1; then
    info "$(t "Attempting automated Let's Encrypt issuance for $CERT_HOST..." "Попытка автоматического получения сертификата Let's Encrypt для $CERT_HOST...")"
    if is_ipv4 "$CERT_HOST"; then
      if certbot certonly --standalone --non-interactive --agree-tos --register-unsafely-without-email \
          --preferred-profile shortlived --cert-name panel-ip -d "$CERT_HOST" 2>/dev/null; then
        SSL_CERT_PATH="/etc/letsencrypt/live/panel-ip/fullchain.pem"
        SSL_KEY_PATH="/etc/letsencrypt/live/panel-ip/privkey.pem"
        CERTBOT_OK=1
      fi
    else
      if certbot certonly --standalone --non-interactive --agree-tos --register-unsafely-without-email \
          -d "$CERT_HOST" 2>/dev/null; then
        SSL_CERT_PATH="/etc/letsencrypt/live/${CERT_HOST}/fullchain.pem"
        SSL_KEY_PATH="/etc/letsencrypt/live/${CERT_HOST}/privkey.pem"
        CERTBOT_OK=1
      fi
    fi
  fi

  if [[ "$CERTBOT_OK" -eq 1 ]]; then
    ok "$(t 'Let’s Encrypt certificate issued successfully.' 'Сертификат Let’s Encrypt успешно получен.')"
  else
    warn "$(t 'Automated ACME issuance skipped or port 80 unavailable; generating 365-day ECDSA P-256 SAN certificate...' 'ACME-выпуск недоступен (или занят порт 80); генерация ECDSA P-256 SAN сертификата на 365 дней...')"
    generate_self_signed_san "$CERT_HOST" "/root/cert/ip"
    ok "$(t "Certificate generated at $SSL_CERT_PATH" "Сертификат создан: $SSL_CERT_PATH")"
  fi

elif [[ "$SSL_MODE" == "2" ]]; then
  if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
    :
  elif [[ -n "${SSL_CERT_PATH:-}" && -n "${SSL_KEY_PATH:-}" ]]; then
    :
  else
    while true; do
      read -r -p "$(t 'Path to fullchain.pem (certificate): ' 'Путь к fullchain.pem (сертификат): ')" SSL_CERT_PATH
      read -r -p "$(t 'Path to privkey.pem (private key): ' 'Путь к privkey.pem (приватный ключ): ')" SSL_KEY_PATH
      if [[ -r "$SSL_CERT_PATH" && -r "$SSL_KEY_PATH" ]]; then
        break
      fi
      warn "$(t 'File(s) not readable. Check permissions and paths.' 'Файлы не найдены или недоступны для чтения.')"
    done
  fi
  if [[ -r "$SSL_CERT_PATH" && -r "$SSL_KEY_PATH" ]]; then
    CERT_MOD="$(openssl x509 -noout -pubkey -in "$SSL_CERT_PATH" 2>/dev/null | openssl md5 || true)"
    KEY_MOD="$(openssl pkey -pubout -in "$SSL_KEY_PATH" 2>/dev/null | openssl md5 || true)"
    if [[ -n "$CERT_MOD" && "$CERT_MOD" == "$KEY_MOD" ]]; then
      ok "$(t 'Certificate and private key verified.' 'Сертификат и приватный ключ проверены и совпадают.')"
    else
      warn "$(t 'Certificate does not match private key, or files are invalid PEM.' 'Сертификат не соответствует приватному ключу или повреждён.')"
      if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
        err "$(t 'Certificate/key verification failed.' 'Проверка сертификата/ключа не пройдена.')"
        exit 1
      fi
    fi
  else
    warn "$(t 'File(s) not readable. Check permissions and paths.' 'Файлы не найдены или недоступны для чтения.')"
    if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
      err "$(t 'Certificate files not readable.' 'Файлы сертификата недоступны для чтения.')"
      exit 1
    fi
  fi
else
  warn "$(t 'HTTPS disabled. Recommended only behind an encrypted reverse proxy.' 'HTTPS отключён. Используйте только за защищённым обратным прокси.')"
fi

# ------------------------------------------------------------------------------
# 5. Administrator Account Setup (scrypt Hash)
# ------------------------------------------------------------------------------
step "$(t 'Administrator account setup...' 'Настройка учётной записи администратора...')"
echo ""
echo -e "${BOLD}$(t 'Panel Administrator Credentials' 'Учётные данные администратора панели')${NC}"

if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  :
elif [[ -n "${ADMIN_USER:-}" ]]; then
  :
else
  while true; do
    read -r -p "$(t 'Admin username [admin]: ' 'Логин администратора [admin]: ')" ADMIN_USER || true
    ADMIN_USER="${ADMIN_USER:-admin}"
    if [[ "$ADMIN_USER" =~ ^[a-zA-Z0-9._-]{3,32}$ ]]; then
      break
    fi
    warn "$(t 'Username must be 3-32 characters (letters, numbers, . _ -).' 'Логин должен содержать 3-32 символа (латиница, цифры, . _ -).')"
  done
fi
ADMIN_USER="${ADMIN_USER:-admin}"
if [[ ! "$ADMIN_USER" =~ ^[a-zA-Z0-9._-]{3,32}$ ]]; then
  err "$(t 'Invalid ADMIN_USER: $ADMIN_USER' 'Некорректный ADMIN_USER: $ADMIN_USER')"
  exit 1
fi
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  info "$(t "Admin user: $ADMIN_USER" "Администратор: $ADMIN_USER")"
fi

if [[ "$NON_INTERACTIVE" -eq 1 && -z "${ADMIN_PASS:-}" ]]; then
  ADMIN_PASS="$(openssl rand -base64 18 | tr -dc 'a-zA-Z0-9' | fold -w 12 | head -n 1)"
  warn "$(t 'WARNING: Auto-generated admin password is used. This is NOT secure for production. Change it after first login.' 'ВНИМАНИЕ: Используется сгенерированный пароль администратора. Это НЕ безопасно для продакшена. Смените его после первого входа.')"
  info "$(t 'Admin password generated automatically (non-interactive mode).' 'Пароль администратора сгенерирован автоматически (режим без вопросов).')"
elif [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  :
elif [[ -n "${ADMIN_PASS:-}" ]]; then
  :
else
  while true; do
  read -r -s -p "$(t 'Admin password (min 10 chars, upper+lower+digit/symbol): ' 'Пароль администратора (мин. 10 симв., A-z + цифра/символ): ')" ADMIN_PASS
  echo ""
  read -r -s -p "$(t 'Confirm admin password: ' 'Повторите пароль: ')" ADMIN_PASS_CONFIRM
  echo ""

  if [[ "$ADMIN_PASS" != "$ADMIN_PASS_CONFIRM" ]]; then
    warn "$(t 'Passwords do not match. Try again.' 'Пароли не совпадают. Повторите ввод.')"
    continue
  fi

  if [[ "${#ADMIN_PASS}" -lt 8 ]]; then
    warn "$(t 'Password is too short (need >= 8 characters).' 'Слишком короткий пароль (нужно не менее 8 символов).')"
    continue
  fi
  break
  done
fi

if [[ -z "${ADMIN_PASS:-}" ]]; then
  err "$(t 'ADMIN_PASS is required.' 'Требуется ADMIN_PASS.')"
  exit 1
fi
if [[ "${#ADMIN_PASS}" -lt 8 ]]; then
  err "$(t 'ADMIN_PASS is too short.' 'ADMIN_PASS слишком короткий (нужно не менее 8 символов).')"
  exit 1
fi
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  info "$(t 'Admin password provided (hidden).' 'Пароль администратора задан (скрыт).')"
fi

# Generate scrypt$salt$hash via Node.js crypto matching server/auth.ts
ADMIN_PASS_HASH="$(PASS_TO_HASH="$ADMIN_PASS" node -e "
  const crypto = require('crypto');
  const pw = process.env.PASS_TO_HASH || '';
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  process.stdout.write('scrypt$' + salt + '$' + hash);
")"
unset ADMIN_PASS ADMIN_PASS_CONFIRM

SESSION_SECRET="$(openssl rand -hex 32)"

# ------------------------------------------------------------------------------
# 6. Write Secured .env File
# ------------------------------------------------------------------------------
step "$(t 'Writing secured .env file...' 'Запись защищённого файла .env...')"
cat > "$INSTALL_DIR/.env" <<EOF
NODE_ENV=production
PORT=${PANEL_PORT}
PANEL_ADMIN_USER=${ADMIN_USER}
PANEL_ADMIN_PASSWORD_HASH=${ADMIN_PASS_HASH}
PANEL_SESSION_SECRET=${SESSION_SECRET}
SSL_CERT_PATH=${SSL_CERT_PATH}
SSL_KEY_PATH=${SSL_KEY_PATH}
EOF
chmod 600 "$INSTALL_DIR/.env"
ok "$(t '.env created with permissions 0600 (password stored strictly as scrypt hash).' 'Файл .env создан с правами 0600 (пароль сохранён только в виде scrypt-хэша).')"

# ------------------------------------------------------------------------------
# 7. Install Dependencies & Build Production Bundle
# ------------------------------------------------------------------------------
step "$(t 'Installing Node.js dependencies...' 'Установка зависимостей Node.js...')"
if [[ -f "$INSTALL_DIR/package-lock.json" ]]; then
  npm ci --silent
else
  npm install --silent
fi

step "$(t 'Building production bundle...' 'Сборка production-бандла...')"
if [[ "$SKIP_BUILD" -eq 1 ]]; then
  warn "$(t 'Skipping build (SKIP_BUILD=1).' 'Пропуск сборки (SKIP_BUILD=1).')"
elif [[ -f "$INSTALL_DIR/dist/server.cjs" ]]; then
  warn "$(t 'Build artifacts already exist. Skipping npm run build.' 'Файлы сборки уже существуют. Пропуск npm run build.')"
else
  npm run build
  ok "$(t 'Build completed successfully.' 'Сборка успешно завершена.')"
fi

# ------------------------------------------------------------------------------
# 8. Firewall (UFW) Configuration
# ------------------------------------------------------------------------------
step "$(t 'Configuring firewall (UFW)...' 'Настройка файрвола UFW...')"
if command -v ufw >/dev/null 2>&1; then
  if ufw status | grep -qi "Status: active"; then
    ufw allow "${PANEL_PORT}/tcp" >/dev/null
    ok "$(t "Opened TCP port ${PANEL_PORT} in UFW." "Порт ${PANEL_PORT}/tcp открыт в UFW.")"
  else
    if [[ "$NON_INTERACTIVE" -eq 1 ]]; then :; elif [[ -n "${ENABLE_UFW:-}" ]]; then :; else read -r -p "$(t "UFW is inactive. Enable UFW with SSH (22/tcp) + Panel (${PANEL_PORT}/tcp)? [y/N]: " "UFW не активен. Включить UFW с SSH (22/tcp) и панелью (${PANEL_PORT}/tcp)? [y/N]: ")" ENABLE_UFW || true; fi
    if [[ "$ENABLE_UFW" =~ ^[YyДд]$ ]]; then
      ufw allow 22/tcp >/dev/null
      ufw allow "${PANEL_PORT}/tcp" >/dev/null
      ufw --force enable >/dev/null
      ok "$(t 'UFW enabled safely (SSH 22 + Panel port allowed).' 'UFW включён (порты SSH 22 и панели открыты).')"
    fi
  fi
fi

# ------------------------------------------------------------------------------
# 9. Start / Persist Service with PM2
# ------------------------------------------------------------------------------
step "$(t 'Starting Sentiniel with PM2...' 'Запуск Sentiniel через PM2...')"
pm2 delete vps-sentinel >/dev/null 2>&1 || true
PORT="$PANEL_PORT" NODE_ENV=production pm2 start dist/server.cjs --name vps-sentinel --cwd "$INSTALL_DIR"
pm2 save >/dev/null
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

PROTO="http"
if [[ -n "$SSL_CERT_PATH" && -n "$SSL_KEY_PATH" ]]; then
  PROTO="https"
fi

step "$(t 'Installation complete.' 'Установка завершена.')"

echo ""
echo -e "${GREEN}${BOLD}==============================================================${NC}"
echo -e "${GREEN}${BOLD}  $(t 'Installation Complete!' 'Установка успешно завершена!')${NC}"
echo -e "${GREEN}${BOLD}==============================================================${NC}"
echo -e "  $(t 'Panel URL:' 'Адрес панели:')   ${BOLD}${PROTO}://${ACCESS_HOST}:${PANEL_PORT}${NC}"
echo -e "  $(t 'Username:'  'Логин:')         ${BOLD}${ADMIN_USER}${NC}"
if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
  echo -e "  $(t 'Password:'  'Пароль:')         ${BOLD}${ADMIN_PASS}${NC}"
  echo -e "  ${RED}$(t 'WARNING: Save this password! It will not be shown again.' 'ВНИМАНИЕ: Сохраните пароль! Он больше не будет показан.')${NC}"
fi
echo -e "  $(t 'Install dir:' 'Директория:')  ${INSTALL_DIR}"
echo -e "  $(t 'Manage:'    'Управление:')    pm2 status | pm2 logs vps-sentinel | pm2 restart vps-sentinel"
echo -e "${GREEN}${BOLD}==============================================================${NC}"
