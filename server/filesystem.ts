import type { FileItem } from '../src/types.ts';

interface VirtualNode {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
  permissions: string;
  octalPermissions: string;
  owner: string;
  group: string;
  content?: string;
}

// In-memory virtual file system representation for the Linux VPS
const vfs = new Map<string, VirtualNode>();

function formatPermissions(octal: string, isDir: boolean): string {
  const map: Record<string, string> = {
    '0': '---',
    '1': '--x',
    '2': '-w-',
    '3': '-wx',
    '4': 'r--',
    '5': 'r-x',
    '6': 'rw-',
    '7': 'rwx',
  };
  const clean = octal.replace(/^0+/, '').padStart(3, '0');
  const u = map[clean[0]] || 'rwx';
  const g = map[clean[1]] || 'r-x';
  const o = map[clean[2]] || 'r-x';
  return (isDir ? 'd' : '-') + u + g + o;
}

// Helper to seed the initial filesystem
function seedVfs() {
  const dirs = [
    '/',
    '/bin',
    '/boot',
    '/etc',
    '/etc/nginx',
    '/etc/nginx/sites-available',
    '/etc/nginx/sites-enabled',
    '/etc/wireguard',
    '/etc/ssh',
    '/home',
    '/home/admin',
    '/root',
    '/root/scripts',
    '/tmp',
    '/usr',
    '/usr/local/bin',
    '/var',
    '/var/log',
    '/var/log/nginx',
    '/var/www',
    '/var/www/html',
    '/var/www/vps-sentinel',
  ];

  for (const d of dirs) {
    const name = d === '/' ? '/' : d.split('/').pop()!;
    vfs.set(d, {
      name,
      path: d,
      isDirectory: true,
      size: 4096,
      modifiedAt: Date.now() - 3600000 * 24 * 7,
      permissions: 'drwxr-xr-x',
      octalPermissions: '0755',
      owner: 'root',
      group: 'root',
    });
  }

  // Files
  const files: { path: string; size: number; octal: string; owner: string; group: string; content: string }[] = [
    {
      path: '/etc/nginx/nginx.conf',
      size: 1420,
      octal: '0644',
      owner: 'root',
      group: 'root',
      content: `user www-data;
worker_processes auto;
pid /run/nginx.pid;
error_log /var/log/nginx/error.log;
include /etc/nginx/modules-enabled/*.conf;

events {
    worker_connections 4096;
    multi_accept on;
}

http {
    sendfile on;
    tcp_nopush on;
    types_hash_max_size 2048;
    server_tokens off;

    include /etc/nginx/mime.types;
    default_type application/octet-stream;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;

    access_log /var/log/nginx/access.log;
    gzip on;

    include /etc/nginx/conf.d/*.conf;
    include /etc/nginx/sites-enabled/*;
}`,
    },
    {
      path: '/etc/nginx/sites-available/default',
      size: 890,
      octal: '0644',
      owner: 'root',
      group: 'root',
      content: `server {
    listen 80 default_server;
    listen [::]:80 default_server;

    server_name _;
    root /var/www/html;
    index index.html index.htm;

    location / {
        try_files $uri $uri/ =404;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}`,
    },
    {
      path: '/etc/wireguard/wg0.conf',
      size: 640,
      octal: '0600',
      owner: 'root',
      group: 'root',
      content: `[Interface]
Address = 10.8.0.1/24
ListenPort = 51820
PrivateKey = yAn7e+EXAMPLE_PRIVATE_KEY_SERVER_NOT_LEAKED=
SaveConfig = false
PostUp = iptables -A FORWARD -i wg0 -j ACCEPT; iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE
PostDown = iptables -D FORWARD -i wg0 -j ACCEPT; iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE

# Peer 1: iPhone 15 Pro
[Peer]
PublicKey = wG+8dF19xA1x4L2k8pM2nB3vC4xZ5aQ6wE7rT8yU9iO=
AllowedIPs = 10.8.0.2/32

# Peer 2: MacBook Air M3
[Peer]
PublicKey = mAc+9xQ8wE7rT8yU9iOp0aAs1dF2gH3jK4lZ5xC6vB7=
AllowedIPs = 10.8.0.3/32`,
    },
    {
      path: '/etc/ssh/sshd_config',
      size: 1120,
      octal: '0644',
      owner: 'root',
      group: 'root',
      content: `Port 22
Protocol 2
HostKey /etc/ssh/ssh_host_ed25519_key
HostKey /etc/ssh/ssh_host_rsa_key

PermitRootLogin yes
PasswordAuthentication yes
PubkeyAuthentication yes
AuthorizedKeysFile .ssh/authorized_keys

ChallengeResponseAuthentication no
UsePAM yes
X11Forwarding no
PrintMotd no
AcceptEnv LANG LC_*
Subsystem sftp /usr/lib/openssh/sftp-server`,
    },
    {
      path: '/root/.bashrc',
      size: 3771,
      octal: '0644',
      owner: 'root',
      group: 'root',
      content: `# ~/.bashrc: executed by bash(1) for non-login shells.
export PS1='\\[\\033[01;32m\\]\\u@\\h\\[\\033[00m\\]:\\[\\033[01;34m\\]\\w\\[\\033[00m\\]\\$ '
alias ll='ls -alF'
alias la='ls -A'
alias l='ls -CF'
alias ufw-status='ufw status verbose'
alias bbr-check='sysctl net.ipv4.tcp_congestion_control'`,
    },
    {
      path: '/root/scripts/backup.sh',
      size: 920,
      octal: '0755',
      owner: 'root',
      group: 'root',
      content: `#!/usr/bin/env bash
set -euo pipefail
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/var/backups/vps"
mkdir -p "$BACKUP_DIR"
echo "[INFO] Starting VPS snapshot: $TIMESTAMP"
tar -czf "$BACKUP_DIR/snapshot_$TIMESTAMP.tar.gz" /etc /var/www /root/scripts
echo "[SUCCESS] Snapshot finished successfully."`,
    },
    {
      path: '/root/scripts/healthcheck.py',
      size: 580,
      octal: '0755',
      owner: 'root',
      group: 'root',
      content: `#!/usr/bin/env python3
import shutil, psutil, sys
total, used, free = shutil.disk_usage("/")
disk_pct = (used / total) * 100
mem = psutil.virtual_memory()
print(f"Health Check: NVMe Disk: {disk_pct:.1f}% used, RAM: {mem.percent}% used")
if disk_pct > 90:
    print("WARNING: Disk usage exceeds 90%!")
    sys.exit(1)
print("System Status: HEALTHY (OK)")`,
    },
    {
      path: '/var/www/html/index.html',
      size: 712,
      octal: '0644',
      owner: 'www-data',
      group: 'www-data',
      content: `<!DOCTYPE html>
<html>
<head>
    <title>VPS Sentinel Web Server</title>
    <style>
        body { font-family: monospace; background: #0b0d11; color: #10b981; padding: 40px; }
        h1 { color: #fff; }
    </style>
</head>
<body>
    <h1>VPS Sentinel Node - Online</h1>
    <p>Server IPv4: 212.192.210.155</p>
    <p>Status: All microservices and VPN tunnels operational.</p>
</body>
</html>`,
    },
    {
      path: '/var/log/nginx/access.log',
      size: 4500,
      octal: '0640',
      owner: 'www-data',
      group: 'adm',
      content: `178.62.204.15 - - [13/Sep/2026:11:00:01 +0000] "GET / HTTP/1.1" 200 712 "-" "Mozilla/5.0"
10.8.0.2 - - [13/Sep/2026:11:01:23 +0000] "GET /api/vps/system HTTP/1.1" 200 450 "-" "WireGuard-Client"
185.220.101.44 - - [13/Sep/2026:11:02:40 +0000] "GET /.env HTTP/1.1" 403 148 "-" "python-requests/2.28"`,
    },
  ];

  for (const f of files) {
    const name = f.path.split('/').pop()!;
    vfs.set(f.path, {
      name,
      path: f.path,
      isDirectory: false,
      size: f.size,
      modifiedAt: Date.now() - 3600000 * 5,
      permissions: formatPermissions(f.octal, false),
      octalPermissions: f.octal,
      owner: f.owner,
      group: f.group,
      content: f.content,
    });
  }
}

seedVfs();

function normalizePath(rawPath: string): string {
  let p = rawPath.trim();
  if (!p.startsWith('/')) p = '/' + p;
  // Replace multiple slashes
  p = p.replace(/\/+/g, '/');
  if (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }
  return p;
}

export function listDirectory(dirPath: string): { path: string; items: FileItem[] } {
  const norm = normalizePath(dirPath);
  const items: FileItem[] = [];

  for (const [p, node] of vfs.entries()) {
    if (p === norm) continue;

    // Check if node is a direct child of norm
    let parentPath = '';
    const lastSlash = p.lastIndexOf('/');
    if (lastSlash === 0) {
      parentPath = '/';
    } else {
      parentPath = p.slice(0, lastSlash);
    }

    if (parentPath === norm) {
      const ext = node.name.includes('.') ? node.name.split('.').pop() : undefined;
      items.push({
        name: node.name,
        path: node.path,
        isDirectory: node.isDirectory,
        size: node.size,
        modifiedAt: node.modifiedAt,
        permissions: node.permissions,
        octalPermissions: node.octalPermissions,
        owner: node.owner,
        group: node.group,
        extension: ext,
      });
    }
  }

  // Sort: directories first, then alphabetical
  items.sort((a, b) => {
    if (a.isDirectory && !b.isDirectory) return -1;
    if (!a.isDirectory && b.isDirectory) return 1;
    return a.name.localeCompare(b.name);
  });

  return { path: norm, items };
}

export function readFile(filePath: string): { success: boolean; content?: string; error?: string } {
  const norm = normalizePath(filePath);
  const node = vfs.get(norm);
  if (!node) {
    return { success: false, error: 'Файл не найден' };
  }
  if (node.isDirectory) {
    return { success: false, error: 'Указанный путь является директорией' };
  }
  return { success: true, content: node.content ?? '' };
}

export function writeFile(filePath: string, content: string): { success: boolean; error?: string } {
  const norm = normalizePath(filePath);
  const existing = vfs.get(norm);
  if (existing && existing.isDirectory) {
    return { success: false, error: 'Нельзя записать файл поверх директории' };
  }

  const name = norm.split('/').pop()!;
  const size = Buffer.byteLength(content, 'utf8');

  vfs.set(norm, {
    name,
    path: norm,
    isDirectory: false,
    size,
    modifiedAt: Date.now(),
    permissions: existing?.permissions || '-rw-r--r--',
    octalPermissions: existing?.octalPermissions || '0644',
    owner: existing?.owner || 'root',
    group: existing?.group || 'root',
    content,
  });

  return { success: true };
}

export function createDirectory(dirPath: string): { success: boolean; error?: string } {
  const norm = normalizePath(dirPath);
  if (vfs.has(norm)) {
    return { success: false, error: 'Директория или файл уже существует' };
  }

  const name = norm.split('/').pop()!;
  vfs.set(norm, {
    name,
    path: norm,
    isDirectory: true,
    size: 4096,
    modifiedAt: Date.now(),
    permissions: 'drwxr-xr-x',
    octalPermissions: '0755',
    owner: 'root',
    group: 'root',
  });

  return { success: true };
}

export function deleteNode(targetPath: string): { success: boolean; error?: string } {
  const norm = normalizePath(targetPath);
  if (norm === '/') {
    return { success: false, error: 'Запрещено удалять корневую директорию /' };
  }

  if (!vfs.has(norm)) {
    return { success: false, error: 'Объект не найден' };
  }

  // Delete all descendants if directory
  const toDelete: string[] = [];
  for (const p of vfs.keys()) {
    if (p === norm || p.startsWith(norm + '/')) {
      toDelete.push(p);
    }
  }

  for (const p of toDelete) {
    vfs.delete(p);
  }

  return { success: true };
}

export function renameNode(oldPath: string, newPath: string): { success: boolean; error?: string } {
  const normOld = normalizePath(oldPath);
  const normNew = normalizePath(newPath);

  const node = vfs.get(normOld);
  if (!node) {
    return { success: false, error: 'Исходный файл не найден' };
  }
  if (vfs.has(normNew)) {
    return { success: false, error: 'Объект с таким именем уже существует' };
  }

  const newName = normNew.split('/').pop()!;
  vfs.delete(normOld);

  node.name = newName;
  node.path = normNew;
  node.modifiedAt = Date.now();
  vfs.set(normNew, node);

  // If directory, update all children paths
  if (node.isDirectory) {
    const childrenToMove: [string, VirtualNode][] = [];
    for (const [p, child] of vfs.entries()) {
      if (p.startsWith(normOld + '/')) {
        const sub = p.slice(normOld.length);
        const childNewPath = normNew + sub;
        child.path = childNewPath;
        childrenToMove.push([p, child]);
      }
    }
    for (const [p, child] of childrenToMove) {
      vfs.delete(p);
      vfs.set(child.path, child);
    }
  }

  return { success: true };
}

export function changePermissions(
  targetPath: string,
  octal: string,
  owner?: string,
  group?: string
): { success: boolean; error?: string } {
  const norm = normalizePath(targetPath);
  const node = vfs.get(norm);
  if (!node) {
    return { success: false, error: 'Объект не найден' };
  }

  const cleanOctal = octal.padStart(4, '0');
  node.octalPermissions = cleanOctal;
  node.permissions = formatPermissions(cleanOctal, node.isDirectory);
  if (owner) node.owner = owner;
  if (group) node.group = group;
  node.modifiedAt = Date.now();

  return { success: true };
}
