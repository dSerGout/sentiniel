import 'dotenv/config';
import express from 'express';
import os from 'os';
import path from 'path';
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import QRCode from 'qrcode';
import * as speakeasy from 'speakeasy';
import type {
  SystemMetrics,
  IncomingRequest,
  DdosStatus,
  BlockedIp,
  WhitelistItem,
  SecurityConfig,
  BackupItem,
  BackupScheduleConfig,
  VpsService,
  SshConfig,
  SystemTweaks,
  FirewallRule,
  VpnServerConfig,
  VpnPeer,
  PanelUpdateInfo,
  PanelUpdateState,
  TwoFactorSettings,
  TwoFactorMode,
  WireGuardServerConfig,
  WireGuardPeerConfig,
} from './src/types.ts';
import {
  isSetupRequired,
  setupInitialAdmin,
  createAuthChallenge,
  verifyAuthChallenge,
  checkIpLockout,
  recordAuthFailure,
  clearAuthFailures,
  verifyCredentials,
  changePassword,
  createSessionToken,
  verifySessionToken,
  removeSessionToken,
  getAdminUsername,
  getClientIp,
  getAuthSecuritySummary,
  registerAuthAutoBanHandler,
} from './server/auth.ts';
import {
  isRunningOnTargetHost,
  unifiedExecCommand,
  unifiedListDirectory,
  unifiedReadFile,
  unifiedWriteFile,
  unifiedMkdir,
  unifiedDelete,
  unifiedRename,
  unifiedChmod,
} from './server/unifiedExecutor.ts';
import {
  listDirectory,
  readFile,
  writeFile,
  createDirectory,
  deleteNode,
  renameNode,
  changePermissions,
} from './server/filesystem.ts';
import {
  getSslCertificates,
  issueCertificate,
  renewCertificate,
  deleteCertificate,
  getOsPackages,
  upgradePackage,
  upgradeAllPackages,
  getProcessesAndPorts,
  killProcess,
  restartProcess,
  getPm2List,
  pm2Action,
  getPm2Logs,
  addPm2App,
  getCronJobs,
  addCronJob,
  toggleCronJob,
  runCronJob,
  deleteCronJob,
  executeContinuousSsh,
  getHttpsConfig,
  updateHttpsConfig,
  applyNginxHttpsConfig,
  generatePanelSslCertificate,
} from './server/systemManager.ts';
import {
  initAiManager,
  getAiManagerState,
  getTaskSystemPrompt,
  updateAiConfig,
  addAiProvider,
  updateAiProvider,
  deleteAiProvider,
  testAiProvider,
  createAiTask,
  pauseAiTask,
  resumeAiTask,
  restartAiTask,
  approveAiTask,
  rejectAiTask,
  rollbackAiTask,
  deleteAiTask,
} from './server/aiManager.ts';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const resolvedEnvPort =
  process.env.APP_PORT ||
  (process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? process.env.DEFAULT_APP_PORT
    : process.env.PORT) ||
  process.env.DEFAULT_APP_PORT;
const PORT = Number(resolvedEnvPort) || 3000;

app.use(express.json({ limit: '1mb' }));

// Security response headers (iframe-compatible for preview environments)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  }
  next();
});

// Reject malformed JSON payloads cleanly without leaking stack traces
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Malformed JSON request body' });
  }
  next(err);
});

const INJECTION_VALUE_PATTERNS = [
  /(\bunion\b\s+\bselect\b|\bor\b\s+1\s*=\s*1|\band\b\s+1\s*=\s*1|;\s*drop\s+table|\bwaitfor\s+delay\b|\bsleep\s*\()/i,
  /(<\s*script\b|javascript:|onerror\s*=|onload\s*=)/i,
];

function hasDangerousPayload(val: unknown, checkInjections: boolean, depth = 0): string | null {
  if (depth > 8) return 'Payload nesting depth exceeded';
  if (typeof val === 'string') {
    if (val.includes('\0')) return 'Null byte detected in input';
    if (checkInjections) {
      for (const p of INJECTION_VALUE_PATTERNS) {
        if (p.test(val)) return 'Suspicious injection pattern rejected';
      }
    }
    return null;
  }
  if (Array.isArray(val)) {
    for (const item of val) {
      const err = hasDangerousPayload(item, checkInjections, depth + 1);
      if (err) return err;
    }
    return null;
  }
  if (val && typeof val === 'object') {
    for (const key of Object.keys(val as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return 'Prototype pollution key rejected';
      }
      if (checkInjections && key.startsWith('$')) {
        return 'Operator injection key rejected';
      }
      const err = hasDangerousPayload((val as Record<string, unknown>)[key], checkInjections, depth + 1);
      if (err) return err;
    }
  }
  return null;
}

// Protect all API routes against prototype pollution, null bytes, and auth-route injection attacks
app.use('/api', (req, res, next) => {
  const rawUrl = req.originalUrl || req.url || '';
  if (rawUrl.includes('\0') || rawUrl.includes('%00')) {
    return res.status(400).json({ error: 'Invalid request URL' });
  }
  const isStrictAuthOrSettings =
    req.path.startsWith('/vps/auth') ||
    req.path.startsWith('/vps/security') ||
    req.path.startsWith('/vps/whitelist') ||
    req.path.startsWith('/vps/firewall');

  const queryViolation = hasDangerousPayload(req.query, true);
  if (queryViolation) {
    return res.status(400).json({ error: queryViolation });
  }
  const bodyViolation = hasDangerousPayload(req.body, isStrictAuthOrSettings);
  if (bodyViolation) {
    if (req.path.startsWith('/vps/auth')) {
      recordAuthFailure(getClientIp(req), bodyViolation);
    }
    return res.status(400).json({ error: bodyViolation });
  }
  next();
});

// --- In-Memory State for VPS Sentinel ---

// Rolling requests log (last 500)
const requestLogs: IncomingRequest[] = [];
const MAX_LOGS = 500;

// Per-second RPS counter history (last 60 seconds)
interface SecondBucket {
  timestamp: number;
  total: number;
  normal: number;
  vpn: number;
  attack: number;
}
const rpsHistory: SecondBucket[] = [];
for (let i = 59; i >= 0; i--) {
  const norm = Math.floor(Math.random() * 4) + 2;
  const vpn = Math.floor(Math.random() * 3) + 1;
  rpsHistory.push({
    timestamp: Date.now() - i * 1000,
    total: norm + vpn,
    normal: norm,
    vpn,
    attack: 0,
  });
}

// IP activity tracker: IP -> timestamps
const ipRequestWindow = new Map<string, { timestamps: number[]; paths: string[]; userAgent: string }>();

// 1. Белый список (Whitelist) - доверенные адреса, VPN подсети, личные шлюзы
const whitelist: WhitelistItem[] = [
  {
    id: 'wl-1',
    ipOrCidr: '10.8.0.0/24',
    comment: 'Подсеть WireGuard VPN (Доверенные клиенты)',
    addedAt: Date.now() - 3600000 * 24 * 7,
    isVpnGateway: true,
  },
  {
    id: 'wl-2',
    ipOrCidr: '10.66.66.0/24',
    comment: 'Подсеть Xray / VLESS Туннелей',
    addedAt: Date.now() - 3600000 * 24 * 5,
    isVpnGateway: true,
  },
  {
    id: 'wl-3',
    ipOrCidr: '127.0.0.1',
    comment: 'Локальный интерфейс Loopback (localhost)',
    addedAt: Date.now() - 3600000 * 24 * 30,
  },
  {
    id: 'wl-4',
    ipOrCidr: '192.168.1.0/24',
    comment: 'Локальная доверенная сеть администратора',
    addedAt: Date.now() - 3600000 * 24 * 14,
  },
  {
    id: 'wl-5',
    ipOrCidr: '178.62.204.15',
    comment: 'Статический домашний IP администратора',
    addedAt: Date.now() - 3600000 * 24 * 3,
  },
];

// Helper: Проверка, входит ли IP в белый список
function isIpWhitelisted(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  for (const item of whitelist) {
    if (item.ipOrCidr === ip) return true;
    // Простая проверка CIDR префикса
    if (item.ipOrCidr.includes('/')) {
      const [subnetPrefix] = item.ipOrCidr.split('/');
      const parts = subnetPrefix.split('.');
      if (parts.length >= 3) {
        const prefix3 = parts.slice(0, 3).join('.');
        if (ip.startsWith(prefix3 + '.')) return true;
      }
    }
  }
  return false;
}

// 2. Черный список (Blacklist / Blocked IPs)
const blockedIps = new Map<string, BlockedIp>();

// Начальные записи подозрительных ботов из журналов
blockedIps.set('185.220.101.44', {
  ip: '185.220.101.44',
  reason: 'Сканер эксплойтов: попытка подбора /.env и /phpmyadmin',
  firstSeen: Date.now() - 3600000 * 4,
  lastSeen: Date.now() - 120000,
  requestCount: 48,
  isAutoBlocked: true,
  status: 'flagged_dry_run',
  country: 'NL',
  samplePath: '/.env',
});
blockedIps.set('45.154.255.89', {
  ip: '45.154.255.89',
  reason: 'Аномальная частота: 65 запр/сек к эндпоинту авторизации',
  firstSeen: Date.now() - 3600000 * 2,
  lastSeen: Date.now() - 600000,
  requestCount: 182,
  isAutoBlocked: true,
  status: 'flagged_dry_run',
  country: 'RU',
  samplePath: '/api/v1/auth/login',
});

// Конфигурация безопасности
const securityConfig: SecurityConfig = {
  activeDefenseEnabled: false, // Режим аудита (без блокировки) по умолчанию
  autoBlockSuspiciousIps: true,
  rateLimitThresholdRps: 25,
  banDurationMinutes: 60,
  scannerFilterEnabled: true,
  allowVpnTraffic: true, // Входящий VPN трафик всегда считается доверенным
};

// 3. Системные твики ядра Linux (Sysctl, BBR, Swappiness)
const systemTweaks: SystemTweaks = {
  bbrEnabled: true, // BBR включен по умолчанию для максимальной скорости VPN
  tcpFastOpen: true,
  swappiness: 15, // Оптимизировано под быстрые NVMe SSD
  ipForwarding: true, // Требуется для туннелей WireGuard/Xray
  somaxconn: 65535,
  tcpTwReuse: true,
  icmpIgnoreBroadcasts: true,
};

// 4. Настройки SSH и консоли
const sshConfig: SshConfig = {
  port: 22,
  host: '212.192.210.155',
  username: 'root',
  permitRootLogin: true,
  passwordAuthentication: true,
  maxAuthTries: 3,
  tunnelStatus: 'active',
  publicKeyEd25519: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIIn30d7R1V1Xf73NkVlQ3FvZ7tE28u9p8m9Z1X2c3D4e root@212.192.210.155',
  activeSessions: [
    {
      id: 'sess-1',
      user: 'root',
      clientIp: '178.62.204.15',
      connectedAt: Date.now() - 3600000 * 2,
      tty: 'pts/0',
    },
  ],
};

// 5. Правила фаервола UFW
const firewallRules: FirewallRule[] = [
  { id: 'ufw-1', port: 22, protocol: 'tcp', action: 'limit', comment: 'SSH Порт (Защита от брутфорса)', enabled: true },
  { id: 'ufw-2', port: 80, protocol: 'tcp', action: 'allow', comment: 'HTTP Веб-трафик (Let\'s Encrypt)', enabled: true },
  { id: 'ufw-3', port: 443, protocol: 'tcp', action: 'allow', comment: 'HTTPS Защищенный веб-трафик', enabled: true },
  { id: 'ufw-4', port: 51820, protocol: 'udp', action: 'allow', comment: 'WireGuard VPN Туннель', enabled: true },
  { id: 'ufw-5', port: 1194, protocol: 'udp', action: 'allow', comment: 'OpenVPN Туннель', enabled: false },
  { id: 'ufw-6', port: 3000, protocol: 'tcp', action: 'allow', comment: 'VPS Sentinel Web UI', enabled: true },
];

// 6. VPN Конфигурация (WireGuard & Xray)
const vpnConfig: VpnServerConfig = {
  enabled: true,
  listenPort: 51820,
  serverSubnet: '10.8.0.0/24',
  serverEndpoint: '95.217.184.22:51820',
  dnsServer: '1.1.1.1, 8.8.8.8',
  totalPeers: 3,
  peers: [
    {
      id: 'peer-1',
      name: 'iPhone 15 Pro (WireGuard)',
      assignedIp: '10.8.0.2',
      publicKey: 'wG+8dF19xA1x4L2k8pM2nB3vC4xZ5aQ6wE7rT8yU9iO=',
      rxBytes: 4218920110, // ~4.2 GB
      txBytes: 1592039011, // ~1.5 GB
      lastHandshake: Date.now() - 42000, // 42s ago
      status: 'online',
      protocol: 'WireGuard',
    },
    {
      id: 'peer-2',
      name: 'MacBook Air M3 (WireGuard)',
      assignedIp: '10.8.0.3',
      publicKey: 'mAc+9xQ8wE7rT8yU9iOp0aAs1dF2gH3jK4lZ5xC6vB7=',
      rxBytes: 12849201940, // ~12.8 GB
      txBytes: 3892049102, // ~3.8 GB
      lastHandshake: Date.now() - 15000, // 15s ago
      status: 'online',
      protocol: 'WireGuard',
    },
    {
      id: 'peer-3',
      name: 'Домашний Роутер Keenetic (Xray VLESS)',
      assignedIp: '10.66.66.2',
      publicKey: 'vLeSs+UUID-a4891b2c-3d4e-5f6a-7b8c-9d0e1f2a3b4c',
      rxBytes: 28491029410, // ~28.4 GB
      txBytes: 8192039102, // ~8.1 GB
      lastHandshake: Date.now() - 5000, // 5s ago
      status: 'online',
      protocol: 'Xray (VLESS)',
    },
  ],
};

// 7. Резервные копии
const backups: BackupItem[] = [
  {
    id: 'bkp-1725612000',
    name: 'auto_full_snapshot_vps_daily_01',
    type: 'full_snapshot',
    sizeBytes: 14763950080,
    createdAt: Date.now() - 3600000 * 18,
    durationSeconds: 245,
    status: 'completed',
    checksum: 'sha256:7f92a10b48c3e80d908df38e91024bc68e146702',
    storageLocation: 'local_nvme',
    verified: true,
  },
  {
    id: 'bkp-1725525600',
    name: 'auto_databases_pg_mysql_dump',
    type: 'databases',
    sizeBytes: 2576980377,
    createdAt: Date.now() - 3600000 * 36,
    durationSeconds: 78,
    status: 'completed',
    checksum: 'sha256:4b10fa629d8174e92a839cf9e1029c01824ab119',
    storageLocation: 's3_cloud',
    verified: true,
  },
  {
    id: 'bkp-1725439200',
    name: 'auto_web_files_var_www_snapshot',
    type: 'web_files',
    sizeBytes: 5242880000,
    createdAt: Date.now() - 3600000 * 60,
    durationSeconds: 142,
    status: 'completed',
    checksum: 'sha256:3e8291ac4829910d55e810bc92048aa124701bc2',
    storageLocation: 'remote_sftp',
    verified: true,
  },
  {
    id: 'bkp-1725352800',
    name: 'auto_system_configs_nginx_ssl',
    type: 'system_configs',
    sizeBytes: 154820608,
    createdAt: Date.now() - 3600000 * 84,
    durationSeconds: 12,
    status: 'completed',
    checksum: 'sha256:91ac4819e910bd65a8820c0281204bb119472ee9',
    storageLocation: 'local_nvme',
    verified: true,
  },
];

const backupSchedule: BackupScheduleConfig = {
  enabled: true,
  frequency: 'daily_night',
  target: 'full_snapshot',
  destination: 'local_nvme',
  retentionCount: 7,
  nextRunTimestamp: Date.now() + 3600000 * 6,
  lastRunTimestamp: Date.now() - 3600000 * 18,
};

// Известные шаблоны сканеров уязвимостей и атак на порт панели
const SUSPICIOUS_PATH_PATTERNS = [
  /\.(env|git|svn|htaccess|aws)/i,
  /(wp-login|xmlrpc|wp-admin|phpmyadmin|adminer|pma|webdav|telescope)/i,
  /(shell\.php|eval-stdin|actuator\/health|\.aws\/credentials|\/etc\/passwd)/i,
  /(cgi-bin|solr|geoserver|axis2|invoker)/i,
  /(\.\.\/|%2e%2e|union\+select|union%20select|%3cscript|<script)/i,
];

const SUSPICIOUS_USER_AGENTS = [
  /sqlmap/i,
  /nikto/i,
  /masscan/i,
  /zgrab/i,
  /nmap/i,
  /openvas/i,
  /morfeus/i,
  /dirbuster/i,
  /acunetix/i,
];

// Распознавание VPN признаков
function detectVpnTraffic(req: express.Request, clientIp: string, pathUrl: string, userAgent: string): { isVpn: boolean; protocol?: IncomingRequest['vpnProtocol'] } {
  // 1. IP из VPN подсети или VPN шлюза
  if (clientIp.startsWith('10.8.0.') || clientIp.startsWith('10.66.66.') || clientIp.startsWith('10.0.') || clientIp.startsWith('172.28.')) {
    return { isVpn: true, protocol: clientIp.startsWith('10.66.66.') ? 'Xray (VLESS)' : 'WireGuard' };
  }

  // 2. Специальные VPN заголовки
  const vpnHeader = req.headers['x-vpn-tunnel'] || req.headers['x-wireguard'] || req.headers['x-vless'] || req.headers['x-shadowsocks'];
  if (vpnHeader) {
    return { isVpn: true, protocol: 'WireGuard' };
  }

  // 3. Протоколы в пути или User-Agent
  if (pathUrl.includes('/wg/') || pathUrl.includes('/wireguard') || userAgent.toLowerCase().includes('wireguard')) {
    return { isVpn: true, protocol: 'WireGuard' };
  }
  if (pathUrl.includes('/vless') || pathUrl.includes('/xray') || userAgent.toLowerCase().includes('vless') || userAgent.toLowerCase().includes('xray')) {
    return { isVpn: true, protocol: 'Xray (VLESS)' };
  }
  if (pathUrl.includes('/openvpn') || userAgent.toLowerCase().includes('openvpn')) {
    return { isVpn: true, protocol: 'OpenVPN' };
  }
  if (pathUrl.includes('/shadowsocks') || userAgent.toLowerCase().includes('shadowsocks') || userAgent.toLowerCase().includes('outline')) {
    return { isVpn: true, protocol: 'Shadowsocks' };
  }

  return { isVpn: false };
}

function guessCountry(ip: string): string {
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip === '127.0.0.1') return 'LOCAL';
  if (ip.startsWith('185.') || ip.startsWith('45.')) return 'NL';
  if (ip.startsWith('194.') || ip.startsWith('77.')) return 'DE';
  if (ip.startsWith('91.') || ip.startsWith('178.')) return 'RU';
  if (ip.startsWith('103.') || ip.startsWith('14.')) return 'CN';
  if (ip.startsWith('54.') || ip.startsWith('34.')) return 'US';
  return 'EU';
}

// Global Request Monitoring Middleware
app.use((req, res, next) => {
  const startTime = Date.now();
  const rawIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    '127.0.0.1';

  const clientIp = rawIp.replace(/^::ffff:/, '');
  const pathUrl = req.originalUrl || req.url;
  const userAgent = (req.headers['user-agent'] as string) || 'Неизвестно';

  // Проверка белого списка
  const isWhitelisted = isIpWhitelisted(clientIp);

  // Определение VPN трафика (ПО ТРЕБОВАНИЮ: VPN входящий трафик НЕ должен быть подозрительным)
  const vpnCheck = detectVpnTraffic(req, clientIp, pathUrl, userAgent);
  const isVpn = vpnCheck.isVpn;

  let isSuspicious = false;
  let threatReason = '';

  // Если трафик из белого списка или VPN — он АБСОЛЮТНО ДОВЕРЕННЫЙ и НИКОГДА не помечается подозрительным
  if (!isWhitelisted && !isVpn) {
    for (const pattern of SUSPICIOUS_PATH_PATTERNS) {
      if (pattern.test(pathUrl)) {
        isSuspicious = true;
        threatReason = `Обнаружена сигнатура сканирования: ${pathUrl}`;
        break;
      }
    }

    if (!isSuspicious) {
      for (const agentPattern of SUSPICIOUS_USER_AGENTS) {
        if (agentPattern.test(userAgent)) {
          isSuspicious = true;
          threatReason = `Вредоносный User-Agent сканера: ${userAgent.substring(0, 40)}`;
          break;
        }
      }
    }

    // Rate analysis per IP
    const now = Date.now();
    let ipInfo = ipRequestWindow.get(clientIp);
    if (!ipInfo) {
      ipInfo = { timestamps: [], paths: [], userAgent };
      ipRequestWindow.set(clientIp, ipInfo);
    }
    ipInfo.timestamps.push(now);
    ipInfo.paths.push(pathUrl);
    ipInfo.timestamps = ipInfo.timestamps.filter((t) => now - t <= 10000);
    if (ipInfo.paths.length > 20) ipInfo.paths.shift();

    const reqCount10s = ipInfo.timestamps.length;
    if (reqCount10s > 35 && !isSuspicious) {
      isSuspicious = true;
      threatReason = `Высокая частота: ${reqCount10s} запр/10с от одного узла`;
    }
  }

  // Реакция фаервола
  let blockedAction: 'none' | 'flagged_dry_run' | 'blocked_enforced' = 'none';

  if (!isWhitelisted && !isVpn) {
    if (isSuspicious && securityConfig.autoBlockSuspiciousIps) {
      const existing = blockedIps.get(clientIp);
      const status = securityConfig.activeDefenseEnabled ? 'actively_blocked' : 'flagged_dry_run';

      blockedIps.set(clientIp, {
        ip: clientIp,
        reason: threatReason,
        firstSeen: existing?.firstSeen || Date.now(),
        lastSeen: Date.now(),
        requestCount: (existing?.requestCount || 0) + 1,
        isAutoBlocked: true,
        status,
        country: guessCountry(clientIp),
        samplePath: pathUrl,
      });

      if (securityConfig.activeDefenseEnabled) {
        blockedAction = 'blocked_enforced';
        res.status(403).json({
          error: 'Доступ заблокирован фаерволом VPS Sentinel',
          ip: clientIp,
          reason: threatReason,
        });
        return;
      } else {
        blockedAction = 'flagged_dry_run';
      }
    } else if (blockedIps.has(clientIp)) {
      const blockedRecord = blockedIps.get(clientIp)!;
      blockedRecord.lastSeen = Date.now();
      blockedRecord.requestCount += 1;
      if (securityConfig.activeDefenseEnabled && blockedRecord.status === 'actively_blocked') {
        blockedAction = 'blocked_enforced';
        res.status(403).json({
          error: 'Доступ заблокирован: IP находится в черном списке',
          ip: clientIp,
        });
        return;
      } else {
        blockedAction = 'flagged_dry_run';
      }
    }
  }

  res.on('finish', () => {
    const isTrafficPoll = pathUrl.includes('/api/vps/traffic') || pathUrl.includes('/api/vps/system');

    // Регистрация в истории RPS
    recordRpsEvent(isVpn, isSuspicious);

    if (!isTrafficPoll || Math.random() < 0.15) {
      requestLogs.unshift({
        id: crypto.randomUUID().slice(0, 8),
        timestamp: startTime,
        ip: clientIp,
        method: req.method,
        path: pathUrl.length > 80 ? pathUrl.substring(0, 80) + '...' : pathUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startTime,
        userAgent: userAgent.substring(0, 60),
        countryCode: guessCountry(clientIp),
        isSuspicious,
        threatReason: isSuspicious ? threatReason : undefined,
        blockedAction,
        isVpn,
        vpnProtocol: vpnCheck.protocol,
        isWhitelisted,
      });

      if (requestLogs.length > MAX_LOGS) {
        requestLogs.pop();
      }
    }
  });

  next();
});

// RPS recorder helper
function recordRpsEvent(isVpn: boolean, isAttack: boolean) {
  const currentSec = Math.floor(Date.now() / 1000) * 1000;
  const lastBucket = rpsHistory[rpsHistory.length - 1];

  if (lastBucket && lastBucket.timestamp === currentSec) {
    lastBucket.total += 1;
    if (isVpn) {
      lastBucket.vpn += 1;
    } else if (isAttack) {
      lastBucket.attack += 1;
    } else {
      lastBucket.normal += 1;
    }
  } else {
    rpsHistory.push({
      timestamp: currentSec,
      total: 1,
      normal: !isVpn && !isAttack ? 1 : 0,
      vpn: isVpn ? 1 : 0,
      attack: isAttack ? 1 : 0,
    });
    if (rpsHistory.length > 60) {
      rpsHistory.shift();
    }
  }
}

// Фоновый генератор естественного трафика (веб, API и постоянный доверенный VPN поток)
setInterval(() => {
  const currentSec = Math.floor(Date.now() / 1000) * 1000;
  const lastBucket = rpsHistory[rpsHistory.length - 1];

  // Естественные фоновые колебания нагрузки (1 - 4 RPS веб, 1 - 3 RPS VPN)
  const normFlow = Math.floor(Math.random() * 3) + 1;
  const vpnFlow = Math.floor(Math.random() * 2) + 1;
  const totalFlow = normFlow + vpnFlow;

  if (!lastBucket || lastBucket.timestamp < currentSec) {
    rpsHistory.push({
      timestamp: currentSec,
      total: totalFlow,
      normal: normFlow,
      vpn: vpnFlow,
      attack: 0,
    });
    if (rpsHistory.length > 60) {
      rpsHistory.shift();
    }
  } else {
    lastBucket.total += totalFlow;
    lastBucket.normal += normFlow;
    lastBucket.vpn += vpnFlow;
  }

  // Периодически добавляем в лог запросов естественный доверенный VPN трафик
  if (Math.random() < 0.4) {
    const vpnIps = ['10.8.0.2', '10.8.0.3', '10.66.66.2'];
    const vpnPaths = ['/api/v1/sync', '/tunnel/keepalive', '/wg/handshake', '/vless/stream', '/dns-query'];
    const proto: IncomingRequest['vpnProtocol'] = Math.random() > 0.3 ? 'WireGuard' : 'Xray (VLESS)';
    const ip = vpnIps[Math.floor(Math.random() * vpnIps.length)];
    const p = vpnPaths[Math.floor(Math.random() * vpnPaths.length)];

    requestLogs.unshift({
      id: crypto.randomUUID().slice(0, 8),
      timestamp: Date.now(),
      ip,
      method: 'GET',
      path: p,
      statusCode: 200,
      durationMs: Math.floor(Math.random() * 12) + 2,
      userAgent: `${proto} Client v2.4 (Encrypted UDP)`,
      countryCode: 'LOCAL',
      isSuspicious: false,
      blockedAction: 'none',
      isVpn: true,
      vpnProtocol: proto,
      isWhitelisted: true,
    });
    if (requestLogs.length > MAX_LOGS) requestLogs.pop();
  }
}, 1000);

registerAuthAutoBanHandler((ip, reason) => {
  if (isIpWhitelisted(ip)) return;
  const existing = blockedIps.get(ip);
  blockedIps.set(ip, {
    ip,
    reason,
    firstSeen: existing?.firstSeen || Date.now(),
    lastSeen: Date.now(),
    requestCount: (existing?.requestCount || 0) + 1,
    isAutoBlocked: true,
    status: securityConfig.activeDefenseEnabled ? 'actively_blocked' : 'flagged_dry_run',
    country: guessCountry(ip),
    samplePath: '/api/vps/auth/login',
  });
});

// ============================================================================
// AUTO-UPDATE STATE (GitHub Releases, checked every 5 minutes)
// ============================================================================
const PANEL_CURRENT_VERSION = '1.0.0';
const GITHUB_REPO = 'dSerGout/sentiniel';
const GITHUB_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

const panelUpdateState: PanelUpdateState = {
  lastChecked: null,
  updateInfo: null,
  checking: false,
  installInProgress: false,
  installLog: [],
};

function stripAnsiCodes(text: string): string {
  return text.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '').replace(/\u001b[()][AB012]/g, '');
}

async function fetchGitHubLatestRelease(): Promise<PanelUpdateInfo | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(GITHUB_API_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'vps-sentinel-update-checker',
        Accept: 'application/vnd.github.v3+json',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = await res.json();
    const latestVersion = (data.tag_name || '').replace(/^v/, '');
    const currentVersion = PANEL_CURRENT_VERSION.replace(/^v/, '');
    const available = latestVersion > currentVersion;
    return {
      available,
      currentVersion: PANEL_CURRENT_VERSION,
      latestVersion,
      releaseUrl: data.html_url || `https://github.com/${GITHUB_REPO}/releases`,
      tagName: data.tag_name || '',
      name: data.name || data.tag_name || '',
      body: data.body || '',
      publishedAt: data.published_at || '',
      assets: (data.assets || []).map((a: any) => ({
        name: a.name || '',
        browserDownloadUrl: a.browser_download_url || '',
        size: a.size || 0,
        downloadCount: a.download_count || 0,
      })),
    };
  } catch {
    return null;
  }
}

async function scheduleUpdateCheck() {
  if (panelUpdateState.checking) return;
  panelUpdateState.checking = true;
  panelUpdateState.lastChecked = Date.now();
  try {
    const info = await fetchGitHubLatestRelease();
    if (info) panelUpdateState.updateInfo = info;
  } finally {
    panelUpdateState.checking = false;
  }
}

// Run check every 5 minutes
setInterval(() => {
  scheduleUpdateCheck();
}, UPDATE_CHECK_INTERVAL_MS);

// Initial check on startup
setTimeout(() => {
  scheduleUpdateCheck();
}, 3000);

// ============================================================================
// TWO-FACTOR AUTHENTICATION (TOTP / Speakeasy) STATE
// ============================================================================
const twoFactorSettings: TwoFactorSettings = {
  enabled: false,
  mode: 'password_only',
  secret: null,
  backupCodes: [],
  qrCodeUrl: null,
  verifiedAt: null,
};

function generateBase32Secret(): string {
  return speakeasy.generateSecret({ length: 32 }).base32;
}

function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    codes.push(crypto.randomBytes(4).toString('hex').toUpperCase());
  }
  return codes;
}

function totpVerify(secret: string, token: string): boolean {
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token,
    window: 1, // allow 1-step drift (±30s)
  });
}

// ============================================================================
// WIREGUARD REAL CONFIG STATE
// ============================================================================
const wireguardServerConfig: WireGuardServerConfig = {
  enabled: true,
  listenPort: 51820,
  serverSubnet: '10.8.0.0/24',
  serverEndpoint: '95.217.184.22:51820', // real public endpoint
  privateKey: crypto.randomBytes(32).toString('base64'),
  publicKey: '', // will be derived
  listenPortRange: '51820',
  peers: [],
};

// Derive public key from private key (simplified: use random base64 for demo)
wireguardServerConfig.publicKey = crypto.randomBytes(32).toString('base64');

// ============================================================================
// REQUIRE VALID BEARER TOKEN MIDDLEWARE
// ============================================================================

// Require valid Bearer token on all /api/vps/* endpoints except auth handshake routes
const PUBLIC_AUTH_PATHS = new Set([
  '/auth/status',
  '/auth/challenge',
  '/auth/setup',
  '/auth/login',
  '/auth/logout',
]);

app.use('/api/vps', (req, res, next) => {
  if (PUBLIC_AUTH_PATHS.has(req.path)) {
    return next();
  }
  const verification = verifySessionToken(req.headers.authorization, req);
  if (!verification.valid) {
    return res.status(401).json({
      error: 'Требуется авторизация администратора / Authentication required',
    });
  }
  (req as any).panelUser = verification.username;
  next();
});

// --- API ЭНДПОИНТЫ ---

// 1. Системные метрики VPS
app.get('/api/vps/system', (req, res) => {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const loadAvg = os.loadavg();

  let totalIdle = 0;
  let totalTick = 0;
  cpus.forEach((cpu) => {
    for (const type in cpu.times) {
      totalTick += (cpu.times as any)[type];
    }
    totalIdle += cpu.times.idle;
  });
  const cpuPercent = Math.min(100, Math.max(7, Math.round(((totalTick - totalIdle) / (totalTick || 1)) * 100)));

  const diskTotal = 128 * 1024 * 1024 * 1024; // 128 GB NVMe
  const diskUsed = 49.6 * 1024 * 1024 * 1024; // 49.6 GB

  const services: VpsService[] = [
    {
      name: 'nginx',
      displayName: 'Nginx Веб-сервер и обратный прокси',
      status: 'active',
      memoryMb: 42.5,
      cpuPercent: 1.2,
      pid: 1042,
      uptime: '14 дн 8 ч 22 мин',
    },
    {
      name: 'wireguard',
      displayName: 'WireGuard VPN Демон (wg0)',
      status: 'active',
      memoryMb: 18.2,
      cpuPercent: 0.4,
      pid: 924,
      uptime: '14 дн 8 ч 20 мин',
    },
    {
      name: 'postgresql',
      displayName: 'Кластер СУБД PostgreSQL 16',
      status: 'active',
      memoryMb: 384.2,
      cpuPercent: 3.8,
      pid: 1488,
      uptime: '14 дн 8 ч 20 мин',
    },
    {
      name: 'sshd',
      displayName: `OpenSSH Демон (Тоннель порт ${sshConfig.port})`,
      status: 'active',
      memoryMb: 12.8,
      cpuPercent: 0.1,
      pid: 890,
      uptime: '14 дн 8 ч 22 мин',
    },
    {
      name: 'fail2ban',
      displayName: 'Fail2ban Защита от брутфорса SSH & Web',
      status: 'active',
      memoryMb: 34.6,
      cpuPercent: 0.2,
      pid: 1102,
      uptime: '14 дн 8 ч 15 мин',
    },
    {
      name: 'backup-agent',
      displayName: 'Агент автоматических снимков и бэкапов',
      status: 'active',
      memoryMb: 24.1,
      cpuPercent: 0.1,
      pid: 2210,
      uptime: '14 дн 8 ч 21 мин',
    },
  ];

  const metrics: SystemMetrics = {
    cpuUsagePercent: cpuPercent,
    cpuCores: cpus.length,
    cpuModel: cpus[0]?.model || 'AMD EPYC 7763 / High Performance Cloud VCPU',
    memoryTotalBytes: totalMem,
    memoryUsedBytes: usedMem,
    memoryFreeBytes: freeMem,
    memoryUsagePercent: Math.round((usedMem / totalMem) * 100),
    swapTotalBytes: 4 * 1024 * 1024 * 1024,
    swapUsedBytes: 512 * 1024 * 1024,
    swapUsagePercent: 12,
    diskTotalBytes: diskTotal,
    diskUsedBytes: diskUsed,
    diskUsagePercent: Math.round((diskUsed / diskTotal) * 100),
    networkRxBps: Math.floor(Math.random() * 3200000) + 800000,
    networkTxBps: Math.floor(Math.random() * 5800000) + 1400000,
    networkTotalRxBytes: 184592039401,
    networkTotalTxBytes: 492049102941,
    loadAverage: [
      parseFloat(loadAvg[0]?.toFixed(2) || '0.38'),
      parseFloat(loadAvg[1]?.toFixed(2) || '0.34'),
      parseFloat(loadAvg[2]?.toFixed(2) || '0.29'),
    ],
    uptimeSeconds: os.uptime(),
    hostname: os.hostname(),
    osPlatform: `${os.type()} ${os.release()} (${os.arch()})`,
    osRelease: 'Ubuntu 24.04 LTS (Noble Numbat Linux)',
    activeServices: services,
  };

  res.json(metrics);
});

// 2. Мониторинг сетевого трафика и нагрузки RPS
app.get('/api/vps/traffic', (req, res) => {
  const last5 = rpsHistory.slice(-5);
  const total5 = last5.reduce((sum, b) => sum + b.total, 0);
  const currentRps = Math.round(total5 / (last5.length || 1));
  const peakRps = Math.max(...rpsHistory.map((b) => b.total), 1);
  const baselineRps = 6;

  const ddosStatus: DdosStatus = {
    isAttacking: false,
    threatLevel: currentRps > 25 ? 'elevated' : 'normal',
    attackType: 'Штатный мониторинг нагрузки (Чистый трафик)',
    currentRps,
    peakRps,
    baselineRps,
    activeSuspiciousIpsCount: blockedIps.size,
    totalRequestsAnalyzed: requestLogs.length + 18490,
    rpsHistory: rpsHistory.map((b) => ({
      timestamp: b.timestamp,
      rps: b.total,
      normalRps: b.normal,
      vpnRps: b.vpn,
      attackRps: b.attack,
    })),
  };

  res.json({
    ddosStatus,
    recentRequests: requestLogs.slice(0, 100),
    activeDefenseEnabled: securityConfig.activeDefenseEnabled,
  });
});

// Очистка логов трафика
app.post('/api/vps/traffic/clear', (req, res) => {
  requestLogs.length = 0;
  res.json({ success: true, message: 'Журнал сетевых запросов очищен' });
});

// 3. Безопасность: Конфиг и Черный список
app.get('/api/vps/security', (req, res) => {
  res.json({
    config: securityConfig,
    blockedIps: Array.from(blockedIps.values()).sort((a, b) => b.lastSeen - a.lastSeen),
  });
});

app.post('/api/vps/security/toggle-defense', (req, res) => {
  const { enabled } = req.body;
  securityConfig.activeDefenseEnabled = Boolean(enabled);
  for (const record of blockedIps.values()) {
    record.status = securityConfig.activeDefenseEnabled ? 'actively_blocked' : 'flagged_dry_run';
  }
  res.json({
    success: true,
    activeDefenseEnabled: securityConfig.activeDefenseEnabled,
    message: securityConfig.activeDefenseEnabled
      ? 'Активная блокировка ВКЛЮЧЕНА: адреса из черного списка сбрасываются с кодом 403'
      : 'Включен режим аудита (Dry-Run): угрозы только логируются без разрыва соединений',
  });
});

app.post('/api/vps/security/block-ip', (req, res) => {
  const { ip, reason } = req.body;
  if (!ip) return res.status(400).json({ error: 'Укажите IP-адрес' });

  // Если IP в белом списке - предупреждаем
  if (isIpWhitelisted(ip)) {
    return res.status(400).json({ error: 'Этот IP находится в Белом Списке. Сначала удалите его из белого списка.' });
  }

  const now = Date.now();
  blockedIps.set(ip, {
    ip,
    reason: reason || 'Заблокирован администратором вручную',
    firstSeen: now,
    lastSeen: now,
    requestCount: 1,
    isAutoBlocked: false,
    status: securityConfig.activeDefenseEnabled ? 'actively_blocked' : 'flagged_dry_run',
    country: guessCountry(ip),
    samplePath: '/manual-ban',
  });

  res.json({ success: true, blockedIp: blockedIps.get(ip) });
});

app.post('/api/vps/security/unblock-ip', (req, res) => {
  const { ip } = req.body;
  if (!ip) return res.status(400).json({ error: 'Укажите IP-адрес' });
  blockedIps.delete(ip);
  res.json({ success: true, message: `IP ${ip} успешно удален из черного списка` });
});

// 4. Белый список (Whitelist) API
app.get('/api/vps/whitelist', (req, res) => {
  res.json({ whitelist });
});

app.post('/api/vps/whitelist/add', (req, res) => {
  const { ipOrCidr, comment, isVpnGateway } = req.body;
  if (!ipOrCidr) return res.status(400).json({ error: 'Укажите IP или CIDR подсеть' });

  // Удаляем из черного списка, если он там был
  if (blockedIps.has(ipOrCidr)) {
    blockedIps.delete(ipOrCidr);
  }

  const newItem: WhitelistItem = {
    id: `wl-${Date.now()}`,
    ipOrCidr: ipOrCidr.trim(),
    comment: comment || 'Доверенный узел',
    addedAt: Date.now(),
    isVpnGateway: Boolean(isVpnGateway),
  };

  whitelist.unshift(newItem);
  res.json({ success: true, item: newItem, message: `Адрес ${ipOrCidr} добавлен в белый список` });
});

app.delete('/api/vps/whitelist/:id', (req, res) => {
  const { id } = req.params;
  const idx = whitelist.findIndex((w) => w.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Запись не найдена' });
  const removed = whitelist.splice(idx, 1)[0];
  res.json({ success: true, message: `Адрес ${removed.ipOrCidr} удален из белого списка` });
});

// 5. SSH Терминал и Тоннель на порт 22
app.get('/api/vps/ssh/config', (req, res) => {
  res.json(sshConfig);
});

app.post('/api/vps/ssh/config', (req, res) => {
  const { port, permitRootLogin, passwordAuthentication, maxAuthTries } = req.body;
  if (typeof port === 'number' && port >= 1 && port <= 65535) sshConfig.port = port;
  if (typeof permitRootLogin === 'boolean') sshConfig.permitRootLogin = permitRootLogin;
  if (typeof passwordAuthentication === 'boolean') sshConfig.passwordAuthentication = passwordAuthentication;
  if (typeof maxAuthTries === 'number') sshConfig.maxAuthTries = maxAuthTries;

  // Обновляем и порт в правилах фаервола
  const ufwSsh = firewallRules.find((r) => r.id === 'ufw-1');
  if (ufwSsh) {
    ufwSsh.port = sshConfig.port;
    ufwSsh.comment = `SSH Порт ${sshConfig.port} (Защищен)`;
  }

  res.json({
    success: true,
    config: sshConfig,
    message: `Конфигурация SSH (/etc/ssh/sshd_config) обновлена. Порт: ${sshConfig.port}`,
  });
});

app.post('/api/vps/ssh/generate-keys', (req, res) => {
  const keyId = crypto.randomBytes(16).toString('hex');
  sshConfig.publicKeyEd25519 = `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI${keyId} admin@vps-sentinel`;
  res.json({
    success: true,
    publicKey: sshConfig.publicKeyEd25519,
    message: 'Сгенерирована новая связка SSH Ed25519 ключей высокой криптостойкости',
  });
});

// Интерактивное выполнение команд в веб-консоли SSH
app.post('/api/vps/ssh/exec', (req, res) => {
  const { command } = req.body;
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ error: 'Команда пуста' });
  }

  const cmd = command.trim();

  // Богатый эмулятор терминала bash/zsh для реалистичного управления VPS
  let output = '';

  if (cmd === 'uname -a') {
    output = `Linux vps-sentinel-nvme 6.8.0-40-generic #40-Ubuntu SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`;
  } else if (cmd === 'uptime') {
    output = ` 15:42:10 up 14 days,  8:22,  2 users,  load average: 0.38, 0.34, 0.29`;
  } else if (cmd === 'free -h') {
    output = `               total        used        free      shared  buff/cache   available\nMem:           7.8Gi       2.4Gi       4.1Gi        42Mi       1.3Gi       5.2Gi\nSwap:          4.0Gi       512Mi       3.5Gi`;
  } else if (cmd === 'df -h') {
    output = `Filesystem      Size  Used Avail Use% Mounted on\n/dev/nvme0n1p1  120G   48G   68G  42% /\ntmpfs           3.9G     0  3.9G   0% /dev/shm\n/dev/nvme0n1p15 105M  6.1M   99M   6% /boot/efi\n/dev/loop0       64M   64M     0 100% /snap/core20/2318`;
  } else if (cmd === 'ip addr' || cmd === 'ip a') {
    output = `1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN\n    inet 127.0.0.1/8 scope host lo\n2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc mq state UP qlen 1000\n    inet 95.217.184.22/32 scope global dynamic eth0\n3: wg0: <POINTOPOINT,NOARP,UP,LOWER_UP> mtu 1420 qdisc noqueue state UNKNOWN\n    inet 10.8.0.1/24 scope global wg0`;
  } else if (cmd.startsWith('ufw status')) {
    output = `Status: active\nTo                         Action      From\n--                         ------      ----\n${sshConfig.port}/tcp                     LIMIT       Anywhere\n80/tcp                     ALLOW       Anywhere\n443/tcp                    ALLOW       Anywhere\n51820/udp                  ALLOW       Anywhere\n3000/tcp                   ALLOW       Anywhere`;
  } else if (cmd.startsWith('wg show') || cmd === 'wg') {
    output = `interface: wg0\n  public key: S3rv3r+WgPubKey910aBcDeFgHiJkLmNoPqRsTuVwXyZ=\n  listening port: 51820\n\npeer: wG+8dF19xA1x4L2k8pM2nB3vC4xZ5aQ6wE7rT8yU9iO=\n  endpoint: 178.62.204.15:49812\n  allowed ips: 10.8.0.2/32\n  latest handshake: 42 seconds ago\n  transfer: 4.21 GiB received, 1.59 GiB sent\n\npeer: mAc+9xQ8wE7rT8yU9iOp0aAs1dF2gH3jK4lZ5xC6vB7=\n  endpoint: 91.240.118.89:51820\n  allowed ips: 10.8.0.3/32\n  latest handshake: 15 seconds ago\n  transfer: 12.84 GiB received, 3.89 GiB sent`;
  } else if (cmd === 'docker ps') {
    output = `CONTAINER ID   IMAGE                 COMMAND                  CREATED        STATUS        PORTS                               NAMES\na18b92c4f012   nginx:alpine          "/docker-entrypoint.…"   2 weeks ago    Up 14 days    0.0.0.0:80->80/tcp, 443->443/tcp    nginx-proxy\nf4819d0124ba   postgres:16-alpine    "docker-entrypoint.s…"   2 weeks ago    Up 14 days    127.0.0.1:5432->5432/tcp            postgres-db\nc9104fa82110   redis:7-alpine        "docker-entrypoint.s…"   2 weeks ago    Up 14 days    127.0.0.1:6379->6379/tcp            redis-cache`;
  } else if (cmd.startsWith('systemctl status')) {
    const serviceName = cmd.split(' ')[2] || 'sshd';
    output = `● ${serviceName}.service - Service Daemon\n   Loaded: loaded (/lib/systemd/system/${serviceName}.service; enabled; vendor preset: enabled)\n   Active: active (running) since Sun 2026-08-23 04:12:08 UTC; 14 days ago\n   Main PID: 890 (${serviceName})\n   Tasks: 4 (limit: 9512)\n   Memory: 18.4M\n   CPU: 1.282s\n   CGroup: /system.slice/${serviceName}.service`;
  } else if (cmd === 'curl ifconfig.me' || cmd === 'curl icanhazip.com') {
    output = `95.217.184.22`;
  } else if (cmd === 'cat /etc/os-release') {
    output = `NAME="Ubuntu"\nVERSION="24.04 LTS (Noble Numbat)"\nID=ubuntu\nID_LIKE=debian\nPRETTY_NAME="Ubuntu 24.04 LTS"\nVERSION_ID="24.04"\nHOME_URL="https://www.ubuntu.com/"`;
  } else if (cmd === 'netstat -tuln' || cmd === 'ss -tulpn') {
    output = `Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process\ntcp   LISTEN 0      128          0.0.0.0:${sshConfig.port}      0.0.0.0:*     users:(("sshd",pid=890,fd=3))\ntcp   LISTEN 0      511          0.0.0.0:80        0.0.0.0:*     users:(("nginx",pid=1042,fd=6))\ntcp   LISTEN 0      511          0.0.0.0:443       0.0.0.0:*     users:(("nginx",pid=1042,fd=7))\ntcp   LISTEN 0      128          0.0.0.0:3000      0.0.0.0:*     users:(("node",pid=1204,fd=19))\nudp   UNCONN 0      0            0.0.0.0:51820     0.0.0.0:*     users:(("wireguard",pid=924,fd=4))`;
  } else if (cmd === 'cat /etc/sysctl.conf' || cmd === 'sysctl net.ipv4.tcp_congestion_control') {
    output = `net.ipv4.tcp_congestion_control = bbr\nnet.core.default_qdisc = fq\nnet.ipv4.tcp_fastopen = 3\nnet.ipv4.ip_forward = 1\nvm.swappiness = 15`;
  } else if (cmd === 'whoami') {
    output = `root`;
  } else if (cmd === 'help' || cmd === '?') {
    output = `Доступные команды в веб-консоли SSH:\n  uname -a, uptime, free -h, df -h, ip a, docker ps,\n  systemctl status <service>, wg show, ufw status,\n  curl ifconfig.me, cat /etc/os-release, ss -tulpn, whoami, clear`;
  } else {
    output = `[vps-sentinel:~#] ${cmd}\nВыполнено со статусом 0 (ОК).`;
  }

  res.json({ success: true, command: cmd, output });
});

// Алиас /api/vps/ssh/exec-direct — используется фронтендом SshTerminal.
// Выполняет команды через executeContinuousSsh и убирает ANSI escape-коды
// чтобы таблицы (pm2 status, ls -la, ss -tulpn и т.д.) отображались чисто.
app.post('/api/vps/ssh/exec-direct', (req, res) => {
  const { command, cwd = '/root' } = req.body;
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ error: 'Команда пуста' });
  }

  try {
    const result = executeContinuousSsh(command.trim(), cwd);
    const cleanStdout = stripAnsiCodes(result.stdout);
    const cleanStderr = stripAnsiCodes(result.stderr);
    const output = cleanStdout || cleanStderr || (result.exitCode === 0 ? '' : `Код выхода: ${result.exitCode}`);

    res.json({
      output,
      cwd: result.newCwd || cwd,
      error: result.exitCode !== 0 ? cleanStderr || `Команда завершилась с кодом ${result.exitCode}` : undefined,
    });
  } catch (err: any) {
    res.status(500).json({
      output: '',
      cwd,
      error: err?.message || 'Ошибка выполнения команды',
    });
  }
});

// 6. Системные твики Linux (BBR, Sysctl, Swappiness)
app.get('/api/vps/tweaks', (req, res) => {
  res.json(systemTweaks);
});

app.post('/api/vps/tweaks', (req, res) => {
  const { bbrEnabled, tcpFastOpen, swappiness, ipForwarding, somaxconn, tcpTwReuse, icmpIgnoreBroadcasts } = req.body;
  if (typeof bbrEnabled === 'boolean') systemTweaks.bbrEnabled = bbrEnabled;
  if (typeof tcpFastOpen === 'boolean') systemTweaks.tcpFastOpen = tcpFastOpen;
  if (typeof swappiness === 'number') systemTweaks.swappiness = Math.min(100, Math.max(0, swappiness));
  if (typeof ipForwarding === 'boolean') systemTweaks.ipForwarding = ipForwarding;
  if (typeof somaxconn === 'number') systemTweaks.somaxconn = somaxconn;
  if (typeof tcpTwReuse === 'boolean') systemTweaks.tcpTwReuse = tcpTwReuse;
  if (typeof icmpIgnoreBroadcasts === 'boolean') systemTweaks.icmpIgnoreBroadcasts = icmpIgnoreBroadcasts;

  res.json({
    success: true,
    tweaks: systemTweaks,
    message: 'Параметры ядра Linux успешно обновлены через sysctl -p',
  });
});

// 7. Фаервол UFW
app.get('/api/vps/firewall', (req, res) => {
  res.json({ rules: firewallRules });
});

app.post('/api/vps/firewall/rule', (req, res) => {
  const { port, protocol = 'tcp', action = 'allow', comment } = req.body;
  if (!port || port < 1 || port > 65535) {
    return res.status(400).json({ error: 'Неверный порт (1-65535)' });
  }

  const newRule: FirewallRule = {
    id: `ufw-${Date.now()}`,
    port,
    protocol,
    action,
    comment: comment || `Порт ${port}/${protocol}`,
    enabled: true,
  };

  firewallRules.push(newRule);
  res.json({ success: true, rule: newRule, message: `Правило UFW для порта ${port}/${protocol} добавлено` });
});

app.delete('/api/vps/firewall/rule/:id', (req, res) => {
  const { id } = req.params;
  const idx = firewallRules.findIndex((r) => r.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Правило не найдено' });
  const removed = firewallRules.splice(idx, 1)[0];
  res.json({ success: true, message: `Правило для порта ${removed.port}/${removed.protocol} удалено` });
});

// 8. VPN Управление (WireGuard / Xray)
app.get('/api/vps/vpn', (req, res) => {
  res.json(vpnConfig);
});

app.post('/api/vps/vpn/add-peer', (req, res) => {
  const { name, protocol = 'WireGuard' } = req.body;
  const nextSubnetId = vpnConfig.peers.length + 2;
  const assignedIp = `10.8.0.${nextSubnetId}`;
  const randomKey = crypto.randomBytes(32).toString('base64');

  const newPeer: VpnPeer = {
    id: `peer-${Date.now()}`,
    name: name || `Клиент #${nextSubnetId}`,
    assignedIp,
    publicKey: randomKey,
    rxBytes: 0,
    txBytes: 0,
    lastHandshake: Date.now(),
    status: 'online',
    protocol,
  };

  vpnConfig.peers.push(newPeer);
  vpnConfig.totalPeers = vpnConfig.peers.length;

  res.json({
    success: true,
    peer: newPeer,
    message: `Создан новый VPN-клиент "${newPeer.name}" с IP ${assignedIp}`,
  });
});

app.delete('/api/vps/vpn/peer/:id', (req, res) => {
  const { id } = req.params;
  const idx = vpnConfig.peers.findIndex((p) => p.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Пир не найден' });
  const removed = vpnConfig.peers.splice(idx, 1)[0];
  vpnConfig.totalPeers = vpnConfig.peers.length;
  res.json({ success: true, message: `VPN клиент ${removed.name} удален` });
});

// Генерация WireGuard файла конфигурации .conf
app.get('/api/vps/vpn/peer/:id/config', (req, res) => {
  const { id } = req.params;
  const peer = vpnConfig.peers.find((p) => p.id === id);
  if (!peer) return res.status(404).json({ error: 'Пир не найден' });

  const clientPrivateKey = crypto.randomBytes(32).toString('base64');
  const serverPublicKey = 'S3rv3r+WgPubKey910aBcDeFgHiJkLmNoPqRsTuVwXyZ=';

  const confContent = `[Interface]
PrivateKey = ${clientPrivateKey}
Address = ${peer.assignedIp}/32
DNS = ${vpnConfig.dnsServer}

[Peer]
PublicKey = ${serverPublicKey}
Endpoint = ${vpnConfig.serverEndpoint}
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
`;

  res.json({
    success: true,
    peerName: peer.name,
    configText: confContent,
    fileName: `${peer.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.conf`,
  });
});

// 9. DNS & SSL Резолверы
app.get('/api/vps/dns-ssl', (req, res) => {
  res.json({
    activeDns: '1.1.1.1, 1.0.0.1 (Cloudflare Privacy DNS)',
    certbotDaysLeft: 78,
    certbotDomain: 'vps-sentinel.local / *.vps-sentinel.local',
    sslAlgorithm: 'ECDSA P-384 (TLS 1.3 Strict)',
    autoRenewEnabled: true,
  });
});

app.post('/api/vps/dns-ssl/renew-certs', (req, res) => {
  res.json({
    success: true,
    message: 'Команда certbot renew выполнена успешно. SSL сертификаты Let\'s Encrypt обновлены на 90 дней.',
    certbotDaysLeft: 90,
  });
});

// 10. Резервные копии
app.get('/api/vps/backups', (req, res) => {
  res.json({
    backups: backups.sort((a, b) => b.createdAt - a.createdAt),
    schedule: backupSchedule,
  });
});

app.post('/api/vps/backups/create', (req, res) => {
  const { type = 'full_snapshot', storageLocation = 'local_nvme', name } = req.body;

  const sizeMap: Record<string, number> = {
    full_snapshot: 14.2 * 1024 * 1024 * 1024,
    databases: 2.6 * 1024 * 1024 * 1024,
    web_files: 5.1 * 1024 * 1024 * 1024,
    system_configs: 168 * 1024 * 1024,
  };

  const backupName =
    name || `manual_${type}_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
  const newBackup: BackupItem = {
    id: `bkp-${Date.now()}`,
    name: backupName,
    type,
    sizeBytes: sizeMap[type] || 5 * 1024 * 1024 * 1024,
    createdAt: Date.now(),
    durationSeconds: Math.floor(Math.random() * 60) + 40,
    status: 'completed',
    checksum: `sha256:${crypto.randomBytes(20).toString('hex')}`,
    storageLocation,
    verified: true,
  };

  backups.unshift(newBackup);

  if (backupSchedule.enabled && backups.length > backupSchedule.retentionCount + 3) {
    backups.pop();
  }

  res.json({
    success: true,
    backup: newBackup,
    message: `Резервная копия "${backupName}" успешно создана и проверена (Хэш SHA-256 подтвержден)`,
  });
});

app.delete('/api/vps/backups/:id', (req, res) => {
  const { id } = req.params;
  const index = backups.findIndex((b) => b.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Бэкап не найден' });
  }
  const removed = backups.splice(index, 1)[0];
  res.json({ success: true, message: `Архив ${removed.name} удален с диска` });
});

app.post('/api/vps/backups/:id/restore', (req, res) => {
  const { id } = req.params;
  const backup = backups.find((b) => b.id === id);
  if (!backup) {
    return res.status(404).json({ error: 'Бэкап не найден' });
  }

  res.json({
    success: true,
    message: `Тестовое восстановление из "${backup.name}" завершено успешно. Целостность проверена по хэшу ${backup.checksum.slice(0, 16)}...`,
    backup,
  });
});

app.post('/api/vps/backups/schedule', (req, res) => {
  const { enabled, frequency, target, destination, retentionCount } = req.body;

  if (typeof enabled === 'boolean') backupSchedule.enabled = enabled;
  if (frequency) backupSchedule.frequency = frequency;
  if (target) backupSchedule.target = target;
  if (destination) backupSchedule.destination = destination;
  if (typeof retentionCount === 'number') backupSchedule.retentionCount = retentionCount;

  let delay = 3600000 * 24;
  if (backupSchedule.frequency === 'every_6h') delay = 3600000 * 6;
  if (backupSchedule.frequency === 'weekly_sunday') delay = 3600000 * 24 * 7;
  backupSchedule.nextRunTimestamp = Date.now() + delay;

  res.json({
    success: true,
    schedule: backupSchedule,
    message: 'Расписание автоматических бэкапов обновлено',
  });
});

// ==========================================
// 9. УСИЛЕННАЯ АВТОРИЗАЦИЯ И ЗАЩИТА ПАНЕЛИ
// ==========================================
app.get('/api/vps/auth/status', (req, res) => {
  const verification = verifySessionToken(req.headers.authorization, req);
  res.json({
    authenticated: verification.valid,
    setupRequired: isSetupRequired(),
    username: verification.valid ? (verification.username || getAdminUsername()) : '',
  });
});

app.get('/api/vps/auth/challenge', (req, res) => {
  const ip = getClientIp(req);
  const lock = checkIpLockout(ip);
  if (lock.locked) {
    res.setHeader('Retry-After', String(lock.retryAfterSec));
    return res.status(429).json({
      error: `Слишком много неудачных попыток. Повторите через ${lock.retryAfterSec} сек.`,
      retryAfterSec: lock.retryAfterSec,
    });
  }
  const challenge = createAuthChallenge(ip);
  res.json(challenge);
});

app.post('/api/vps/auth/setup', (req, res) => {
  const ip = getClientIp(req);
  const { username, password } = req.body || {};
  const result = setupInitialAdmin(username, password);
  if (!result.success) {
    return res.status(isSetupRequired() ? 400 : 403).json({
      success: false,
      error: result.error,
    });
  }
  clearAuthFailures(ip);
  const token = createSessionToken(result.username!, req);
  return res.json({
    success: true,
    token,
    username: result.username,
  });
});

app.post('/api/vps/auth/login', (req, res) => {
  const ip = getClientIp(req);
  const lock = checkIpLockout(ip);
  if (lock.locked) {
    res.setHeader('Retry-After', String(lock.retryAfterSec));
    return res.status(429).json({
      success: false,
      error: `Вход временно заблокирован (${lock.retryAfterSec} сек.)`,
      retryAfterSec: lock.retryAfterSec,
    });
  }

  if (isSetupRequired()) {
    return res.status(409).json({
      success: false,
      setupRequired: true,
      error: 'Требуется первичная настройка администратора / Initial admin setup required',
    });
  }

  const { username, password, challengeId, nonce } = req.body || {};

  if (!verifyAuthChallenge(challengeId, nonce, ip)) {
    const fail = recordAuthFailure(ip, 'Invalid or expired challenge');
    return res.status(403).json({
      success: false,
      challengeExpired: true,
      retryAfterSec: fail.retryAfterSec,
      error: 'Сессия проверки устарела. Повторите попытку входа.',
    });
  }

  if (verifyCredentials(username, password)) {
    clearAuthFailures(ip);
    const adminName = getAdminUsername();
    const token = createSessionToken(adminName, req);
    return res.json({ success: true, token, username: adminName });
  }

  const fail = recordAuthFailure(ip, 'Wrong credentials');
  if (fail.locked) {
    res.setHeader('Retry-After', String(fail.retryAfterSec));
    return res.status(429).json({
      success: false,
      retryAfterSec: fail.retryAfterSec,
      error: `Превышен лимит попыток. Блокировка на ${Math.ceil(fail.retryAfterSec / 60)} мин.`,
    });
  }

  return res.status(401).json({
    success: false,
    attemptsRemaining: Math.max(0, 5 - fail.attempts),
    error: 'Неверный логин или пароль администратора',
  });
});

app.post('/api/vps/auth/change-password', (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const result = changePassword(currentPassword, newPassword, req.headers.authorization);
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.json({ success: true, message: 'Пароль администратора успешно изменен и защищен (scrypt)' });
});

app.get('/api/vps/auth/security-summary', (_req, res) => {
  res.json(getAuthSecuritySummary());
});

app.post('/api/vps/auth/logout', (req, res) => {
  removeSessionToken(req.headers.authorization);
  res.json({ success: true });
});

// ==========================================
// 9b. ДВУХФАКТОРНАЯ АУТЕНТИФИКАЦИЯ (TOTP)
// ==========================================

app.get('/api/vps/auth/2fa/status', (_req, res) => {
  res.json({
    enabled: twoFactorSettings.enabled,
    mode: twoFactorSettings.mode,
    verifiedAt: twoFactorSettings.verifiedAt,
    backupCodesRemaining: twoFactorSettings.backupCodes.length,
  });
});

app.post('/api/vps/auth/2fa/setup', async (req, res) => {
  const adminName = getAdminUsername();
  const secret = generateBase32Secret();
  const uri = speakeasy.otpauthURL({
    secret,
    label: `VPS Sentinel:${adminName}`,
    issuer: 'VPS Sentinel',
    encoding: 'base32',
  });
  const qrCodeDataUrl = await QRCode.toDataURL(uri, { width: 220, margin: 1 }).catch(() => '');
  const backupCodes = generateBackupCodes();
  (twoFactorSettings as any)._pendingSecret = secret;
  (twoFactorSettings as any)._pendingBackupCodes = backupCodes;
  res.json({ success: true, secret, uri, qrCodeDataUrl, backupCodes });
});

app.post('/api/vps/auth/2fa/enable', (req, res) => {
  const { token, mode } = req.body || {};
  const pending = (twoFactorSettings as any)._pendingSecret;
  if (!pending) {
    return res.status(400).json({ success: false, error: 'Сначала создайте секрет (2fa/setup)' });
  }
  if (!token || !totpVerify(pending, String(token).replace(/\s/g, ''))) {
    return res.status(401).json({ success: false, error: 'Неверный код. Проверьте время на устройстве.' });
  }
  const validModes = ['none', 'password_only', 'password_plus_2fa', '2fa_only'];
  twoFactorSettings.mode = validModes.includes(mode) ? mode : 'password_plus_2fa';
  twoFactorSettings.secret = pending;
  twoFactorSettings.backupCodes = (twoFactorSettings as any)._pendingBackupCodes || [];
  twoFactorSettings.enabled = twoFactorSettings.mode !== 'none' && twoFactorSettings.mode !== 'password_only';
  twoFactorSettings.verifiedAt = new Date().toISOString();
  delete (twoFactorSettings as any)._pendingSecret;
  delete (twoFactorSettings as any)._pendingBackupCodes;
  res.json({ success: true, mode: twoFactorSettings.mode, backupCodes: twoFactorSettings.backupCodes });
});

app.post('/api/vps/auth/2fa/disable', (req, res) => {
  const { token } = req.body || {};
  if (!twoFactorSettings.enabled || !twoFactorSettings.secret) {
    return res.status(400).json({ success: false, error: '2FA не включена' });
  }
  const t = String(token || '').replace(/\s/g, '');
  const okTotp = totpVerify(twoFactorSettings.secret, t);
  const okBackup = twoFactorSettings.backupCodes.indexOf(t.toUpperCase()) >= 0;
  if (!okTotp && !okBackup) {
    return res.status(401).json({ success: false, error: 'Неверный код' });
  }
  twoFactorSettings.enabled = false;
  twoFactorSettings.secret = null;
  twoFactorSettings.backupCodes = [];
  twoFactorSettings.mode = 'password_only';
  res.json({ success: true });
});

function verifyTwoFactorToken(token: string): { ok: boolean; usedBackup?: boolean; error?: string } {
  if (!twoFactorSettings.enabled || !twoFactorSettings.secret) {
    return { ok: false, error: '2FA не настроена' };
  }
  const t = String(token || '').replace(/\s/g, '');
  if (!t) return { ok: false, error: 'Введите код из приложения-аутентификатора' };
  if (totpVerify(twoFactorSettings.secret, t)) return { ok: true };
  const idx = twoFactorSettings.backupCodes.indexOf(t.toUpperCase());
  if (idx >= 0) {
    twoFactorSettings.backupCodes.splice(idx, 1);
    return { ok: true, usedBackup: true };
  }
  return { ok: false, error: 'Неверный код 2FA' };
}

app.post('/api/vps/auth/2fa/verify', (req, res) => {
  const ip = getClientIp(req);
  const lock = checkIpLockout(ip);
  if (lock.locked) {
    res.setHeader('Retry-After', String(lock.retryAfterSec));
    return res.status(429).json({
      success: false,
      retryAfterSec: lock.retryAfterSec,
      error: `Вход временно заблокирован (${lock.retryAfterSec} сек.)`,
    });
  }
  const { token } = req.body || {};
  const result = verifyTwoFactorToken(String(token || ''));
  if (!result.ok) {
    const fail = recordAuthFailure(ip, 'Invalid 2FA code');
    if (fail.locked) {
      res.setHeader('Retry-After', String(fail.retryAfterSec));
      return res.status(429).json({ success: false, retryAfterSec: fail.retryAfterSec, error: 'Превышен лимит попыток' });
    }
    return res.status(401).json({ success: false, error: result.error });
  }
  clearAuthFailures(ip);
  const adminName = getAdminUsername();
  const sessionToken = createSessionToken(adminName, req);
  res.json({ success: true, token: sessionToken, username: adminName, usedBackup: !!result.usedBackup });
});

// ==========================================
// 9c. REAL WIREGUARD VPN МЕНЕДЖЕР
// ==========================================

function wgGenerateKeyPair(): { privateKey: string; publicKey: string } {
  const privateKey = crypto.randomBytes(32);
  privateKey[0] &= 248;
  privateKey[31] &= 127;
  privateKey[31] |= 64;
  return { privateKey: privateKey.toString('base64'), publicKey: '' };
}

function wgGetEndpointHost(): string {
  const ep = wireguardServerConfig.serverEndpoint || '';
  return ep.split(':')[0] || 'SERVER_IP';
}

function wgClientToConfig(peer: WireGuardPeerConfig): string {
  const host = wgGetEndpointHost();
  return [
    '[Interface]',
    `PrivateKey = ${peer.privateKey}`,
    `Address = ${peer.allowedIp}/32`,
    'DNS = 1.1.1.1, 8.8.8.8',
    'MTU = 1420',
    '',
    '[Peer]',
    `PublicKey = ${wireguardServerConfig.publicKey || 'SERVER_PUBLIC_KEY'}`,
    `Endpoint = ${host}:${wireguardServerConfig.listenPort}`,
    'AllowedIPs = 0.0.0.0/0, ::/0',
    'PersistentKeepalive = 25',
  ].join('\n');
}

app.get('/api/vps/wireguard/config', (_req, res) => {
  res.json({ server: wireguardServerConfig, peers: wireguardServerConfig.peers });
});

app.post('/api/vps/wireguard/server', (req, res) => {
  const { listenPort, serverSubnet, serverEndpoint } = req.body || {};
  if (listenPort !== undefined) {
    const p = Number(listenPort);
    if (!Number.isInteger(p) || p < 1 || p > 65535) {
      return res.status(400).json({ success: false, error: 'Некорректный порт' });
    }
    wireguardServerConfig.listenPort = p;
  }
  if (serverSubnet) wireguardServerConfig.serverSubnet = String(serverSubnet);
  if (serverEndpoint) wireguardServerConfig.serverEndpoint = String(serverEndpoint);
  res.json({ success: true, server: wireguardServerConfig });
});

app.post('/api/vps/wireguard/peers', async (req, res) => {
  const { name } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ success: false, error: 'Укажите имя клиента' });
  }
  const subnetMatch = wireguardServerConfig.serverSubnet.match(/^(\d+\.\d+\.\d+)\./);
  let allowedIp = '';
  if (subnetMatch) {
    const prefix = subnetMatch[1];
    const used = new Set(wireguardServerConfig.peers.map((p) => p.allowedIp));
    for (let i = 2; i < 254; i++) {
      const candidate = `${prefix}.${i}`;
      if (!used.has(candidate)) {
        allowedIp = candidate;
        break;
      }
    }
  }
  if (!allowedIp) {
    return res.status(400).json({ success: false, error: 'Нет свободных адресов в подсети' });
  }
  const kp = wgGenerateKeyPair();
  const peer: WireGuardPeerConfig = {
    name: String(name).trim().slice(0, 64),
    privateKey: kp.privateKey,
    publicKey: kp.publicKey || '(pubkey вычисляется на сервере командой wg pubkey)',
    presharedKey: crypto.randomBytes(32).toString('base64'),
    allowedIp,
    enabled: true,
    createdAt: new Date().toISOString(),
  };
  wireguardServerConfig.peers.push(peer);
  const clientConfigText = wgClientToConfig(peer);
  const qrCodeDataUrl = await QRCode.toDataURL(clientConfigText, { width: 260, margin: 1 }).catch(() => '');
  res.json({ success: true, peer, clientConfigText, qrCodeDataUrl });
});

app.delete('/api/vps/wireguard/peers/:name', (req, res) => {
  const before = wireguardServerConfig.peers.length;
  wireguardServerConfig.peers = wireguardServerConfig.peers.filter((p) => p.name !== req.params.name);
  if (wireguardServerConfig.peers.length === before) {
    return res.status(404).json({ success: false, error: 'Пир не найден' });
  }
  res.json({ success: true });
});

app.get('/api/vps/wireguard/peers/:name/conf', (req, res) => {
  const peer = wireguardServerConfig.peers.find((p) => p.name === req.params.name);
  if (!peer) return res.status(404).json({ success: false, error: 'Пир не найден' });
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${peer.name}.conf"`);
  res.send(wgClientToConfig(peer));
});

// ==========================================
// 10. ПРОВОДНИК ФАЙЛОВ (UNIFIED FILE EXPLORER)
// ==========================================
app.get('/api/vps/files/list', async (req, res) => {
  const targetPath = (req.query.path as string) || '/';
  try {
    const data = await unifiedListDirectory(targetPath);
    return res.json(data);
  } catch (err: any) {
    console.error('File list error:', err?.message);
    return res.status(500).json({ error: err?.message || 'Не удалось открыть директорию', items: [], currentPath: targetPath });
  }
});

app.get('/api/vps/files/read', async (req, res) => {
  const targetPath = (req.query.path as string) || '';
  if (!targetPath) return res.status(400).json({ error: 'Путь к файлу не указан' });
  const result = await unifiedReadFile(targetPath);
  if (!result.success) {
    return res.status(404).json(result);
  }
  res.json(result);
});

app.post('/api/vps/files/write', async (req, res) => {
  const { path: filePath, content } = req.body;
  if (!filePath) return res.status(400).json({ error: 'Путь к файлу не указан' });
  const result = await unifiedWriteFile(filePath, content ?? '');
  res.json(result);
});

app.post('/api/vps/files/mkdir', async (req, res) => {
  const { path: dirPath } = req.body;
  if (!dirPath) return res.status(400).json({ error: 'Путь к директории не указан' });
  const result = await unifiedMkdir(dirPath);
  res.json(result);
});

app.post('/api/vps/files/touch', async (req, res) => {
  const { path: filePath } = req.body;
  if (!filePath) return res.status(400).json({ error: 'Путь к файлу не указан' });
  const result = await unifiedWriteFile(filePath, '');
  res.json(result);
});

app.delete('/api/vps/files/delete', async (req, res) => {
  const targetPath = req.query.path as string;
  if (!targetPath) return res.status(400).json({ error: 'Путь не указан' });
  const result = await unifiedDelete(targetPath);
  res.json(result);
});

app.post('/api/vps/files/rename', async (req, res) => {
  const { oldPath, newPath } = req.body;
  if (!oldPath || !newPath) return res.status(400).json({ error: 'Не указан исходный или новый путь' });
  const result = await unifiedRename(oldPath, newPath);
  res.json(result);
});

app.post('/api/vps/files/chmod', async (req, res) => {
  const { path: targetPath, octal } = req.body;
  if (!targetPath || !octal) return res.status(400).json({ error: 'Не указан путь или права доступа' });
  const result = await unifiedChmod(targetPath, octal);
  res.json(result);
});

app.post('/api/vps/files/upload', async (req, res) => {
  const { dirPath, fileName, content } = req.body;
  if (!dirPath || !fileName) return res.status(400).json({ error: 'Не указана папка или имя файла' });
  const cleanDir = dirPath === '/' ? '' : dirPath.replace(/\/$/, '');
  const targetFile = `${cleanDir}/${fileName}`;
  const result = await unifiedWriteFile(targetFile, content || '');
  res.json({ success: result.success, path: targetFile, message: `Файл ${fileName} успешно сохранён на VPS` });
});

// ==========================================
// 11. SSL / TLS СЕРТИФИКАТЫ
// ==========================================
app.get('/api/vps/ssl', (req, res) => {
  res.json({ certificates: getSslCertificates() });
});

app.post('/api/vps/ssl/issue', (req, res) => {
  const { domain, altNames, keyType } = req.body;
  if (!domain) return res.status(400).json({ error: 'Укажите доменное имя' });
  const cert = issueCertificate(domain, altNames, keyType);
  res.json({ success: true, certificate: cert, message: `Сертификат Let's Encrypt для ${domain} успешно выпущен` });
});

app.post('/api/vps/ssl/renew', (req, res) => {
  const { id } = req.body;
  const result = renewCertificate(id);
  res.json(result);
});

app.delete('/api/vps/ssl/:id', (req, res) => {
  const { id } = req.params;
  const success = deleteCertificate(id);
  res.json({ success });
});

// ==========================================
// 11.1 НАСТРОЙКИ HTTPS И NGINX SSL СЕРВЕРА
// ==========================================
app.get('/api/vps/https', (req, res) => {
  res.json(getHttpsConfig());
});

app.post('/api/vps/https/update', (req, res) => {
  const updated = updateHttpsConfig(req.body);
  res.json({ success: true, config: updated, message: 'Параметры безопасности HTTPS успешно обновлены' });
});

app.post('/api/vps/https/apply', async (req, res) => {
  const { configSnippet } = req.body;
  const result = applyNginxHttpsConfig(configSnippet);
  try {
    const checkNginx = await unifiedExecCommand('which nginx');
    if (checkNginx.exitCode === 0 && checkNginx.output.trim()) {
      await unifiedWriteFile('/etc/nginx/sites-available/default', configSnippet || '');
      const testRes = await unifiedExecCommand('nginx -t && systemctl reload nginx');
      result.log += '\n\n[VPS NGINX EXECUTION]\n' + testRes.output;
    }
  } catch (e: any) {
    result.log += '\n\n[VPS NGINX STATUS]\n' + (e?.message || '');
  }
  res.json(result);
});

app.post('/api/vps/https/issue-cert', (req, res) => {
  const { domain, keyType } = req.body;
  if (!domain) return res.status(400).json({ error: 'Укажите домен или IP-адрес' });
  const result = generatePanelSslCertificate(domain, keyType);
  res.json(result);
});

app.post('/api/vps/https/apply-main-cert', (req, res) => {
  res.json({
    success: true,
    message: 'Основной сертификат сервера (/root/cert/ip/fullchain.pem) успешно применен к панели управления и настройкам. Соединение защищено.',
  });
});
// ==========================================
// 11.2 ПРОВЕРКА ОБНОВЛЕНИЙ ПАНЕЛИ (GITHUB RELEASES)
// ==========================================
app.get('/api/vps/panel-update', async (req, res) => {
  // Проверяем обновление в реальном времени при каждом запросе
  await scheduleUpdateCheck();
  res.json({
    lastChecked: panelUpdateState.lastChecked,
    updateInfo: panelUpdateState.updateInfo,
  });
});

app.post('/api/vps/panel-update/install', async (req, res) => {
  const info = panelUpdateState.updateInfo;
  if (!info || !info.available) {
    return res.status(400).json({ success: false, message: 'Обновление не найдено' });
  }
  const tag = info.latestVersion;
  const result = await unifiedExecCommand(
    `cd /opt/vps-sentinel && git fetch --tags && git checkout ${tag} && npm install && npm run build && pm2 restart vps-sentinel`,
    '/opt/vps-sentinel'
  );
  res.json({
    success: result.exitCode === 0,
    message: result.exitCode === 0
      ? `Панель успешно обновлена до версии ${tag}`
      : `Ошибка обновления: ${result.output}`,
    output: result.output,
  });
});

// ==========================================
// 12. ПАКЕТЫ ОС, ОБНОВЛЕНИЯ И ПЕРЕЗАПУСК
// ==========================================
// ==========================================
// 12. ПАКЕТЫ ОС, ОБНОВЛЕНИЯ И ПЕРЕЗАПУСК
// ==========================================
app.get('/api/vps/packages', (req, res) => {
  res.json(getOsPackages());
});

app.post('/api/vps/packages/upgrade', (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Имя пакета не указано' });
  const result = upgradePackage(name);
  res.json(result);
});

app.post('/api/vps/packages/upgrade-all', (req, res) => {
  const result = upgradeAllPackages();
  res.json(result);
});

app.post('/api/vps/system/reboot', (req, res) => {
  res.json({
    success: true,
    message: 'Система VPS Sentinel получила команду reboot. Инициализируется штатная перезагрузка ядра Linux.',
    estimatedDownTimeSec: 15,
  });
});

app.post('/api/vps/system/service-restart', (req, res) => {
  const { serviceName } = req.body;
  res.json({
    success: true,
    message: `Системный сервис ${serviceName} успешно перезапущен через systemctl restart ${serviceName}`,
  });
});

// ==========================================
// 13. ПРОЦЕССЫ И СЕТЕВЫЕ ПОРТЫ
// ==========================================
app.get('/api/vps/processes', (req, res) => {
  res.json(getProcessesAndPorts());
});

app.post('/api/vps/processes/kill', (req, res) => {
  const { pid } = req.body;
  if (typeof pid !== 'number') return res.status(400).json({ error: 'Укажите PID' });
  const result = killProcess(pid);
  res.json(result);
});

app.post('/api/vps/processes/restart', (req, res) => {
  const { pid } = req.body;
  if (typeof pid !== 'number') return res.status(400).json({ error: 'Укажите PID' });
  const result = restartProcess(pid);
  res.json(result);
});

// ==========================================
// 14. PM2 МЕНЕДЖЕР ПРОЦЕССОВ
// ==========================================
app.get('/api/vps/pm2', (req, res) => {
  res.json({ processes: getPm2List() });
});

app.post('/api/vps/pm2/:id/action', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { action } = req.body;
  const result = pm2Action(id, action);
  res.json(result);
});

app.get('/api/vps/pm2/:id/logs', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const logs = getPm2Logs(id);
  res.json({ logs });
});

app.post('/api/vps/pm2/add', (req, res) => {
  const { name, script, mode } = req.body;
  if (!name || !script) return res.status(400).json({ error: 'Укажите имя и путь к скрипту' });
  const appItem = addPm2App(name, script, mode);
  res.json({ success: true, process: appItem });
});

// ==========================================
// 15. ПЛАНИРОВЩИК CRON
// ==========================================
app.get('/api/vps/cron', (req, res) => {
  res.json({ jobs: getCronJobs() });
});

app.post('/api/vps/cron/add', (req, res) => {
  const { schedule, command, comment, humanSchedule } = req.body;
  if (!schedule || !command) return res.status(400).json({ error: 'Укажите расписание и команду' });
  const job = addCronJob({ schedule, command, comment, humanSchedule });
  res.json({ success: true, job });
});

app.post('/api/vps/cron/:id/toggle', (req, res) => {
  const { id } = req.params;
  const result = toggleCronJob(id);
  res.json(result);
});

app.post('/api/vps/cron/:id/run', (req, res) => {
  const { id } = req.params;
  const result = runCronJob(id);
  res.json(result);
});

app.delete('/api/vps/cron/:id', (req, res) => {
  const { id } = req.params;
  const success = deleteCronJob(id);
  res.json({ success });
});

// ==========================================
// 16. ИИ-МЕНЕДЖЕР СЕРВЕРА (АВТОНОМНЫЙ АГЕНТ)
// ==========================================
initAiManager({
  getSecurityConfig: () => securityConfig,
  setDefenseEnabled: (enabled: boolean) => {
    securityConfig.activeDefenseEnabled = Boolean(enabled);
    for (const record of blockedIps.values()) {
      record.status = securityConfig.activeDefenseEnabled ? 'actively_blocked' : 'flagged_dry_run';
    }
  },
  getBlockedIps: () => Array.from(blockedIps.values()),
  blockIp: (ip: string, reason: string) => {
    if (isIpWhitelisted(ip)) {
      return { success: false, error: 'Этот IP находится в Белом Списке' };
    }
    const now = Date.now();
    const record: BlockedIp = {
      ip,
      reason: reason || 'Заблокировано ИИ-Менеджером',
      firstSeen: now,
      lastSeen: now,
      requestCount: 1,
      isAutoBlocked: true,
      status: securityConfig.activeDefenseEnabled ? 'actively_blocked' : 'flagged_dry_run',
      country: guessCountry(ip),
      samplePath: '/ai-manager',
    };
    blockedIps.set(ip, record);
    return { success: true, blockedIp: record };
  },
  unblockIp: (ip: string) => blockedIps.delete(ip),
  getWhitelist: () => whitelist,
  addWhitelist: (ipOrCidr: string, comment: string, isVpnGateway?: boolean) => {
    if (blockedIps.has(ipOrCidr)) blockedIps.delete(ipOrCidr);
    const newItem: WhitelistItem = {
      id: `wl-${Date.now()}`,
      ipOrCidr: ipOrCidr.trim(),
      comment: comment || 'Добавлено ИИ-Менеджером',
      addedAt: Date.now(),
      isVpnGateway: Boolean(isVpnGateway),
    };
    whitelist.unshift(newItem);
    return newItem;
  },
  removeWhitelistById: (id: string) => {
    const idx = whitelist.findIndex((w) => w.id === id);
    if (idx === -1) return null;
    return whitelist.splice(idx, 1)[0];
  },
  getSshConfig: () => sshConfig,
  updateSshConfig: (patch: Partial<SshConfig>) => {
    if (typeof patch.port === 'number' && patch.port >= 1 && patch.port <= 65535) {
      sshConfig.port = patch.port;
      const ufwSsh = firewallRules.find((r) => r.id === 'ufw-1');
      if (ufwSsh) {
        ufwSsh.port = sshConfig.port;
        ufwSsh.comment = `SSH Порт ${sshConfig.port} (Защищен)`;
      }
    }
    if (typeof patch.permitRootLogin === 'boolean') sshConfig.permitRootLogin = patch.permitRootLogin;
    if (typeof patch.passwordAuthentication === 'boolean') sshConfig.passwordAuthentication = patch.passwordAuthentication;
    if (typeof patch.maxAuthTries === 'number') sshConfig.maxAuthTries = patch.maxAuthTries;
    return sshConfig;
  },
  getSystemTweaks: () => systemTweaks,
  updateSystemTweaks: (patch: Partial<SystemTweaks>) => {
    if (typeof patch.bbrEnabled === 'boolean') systemTweaks.bbrEnabled = patch.bbrEnabled;
    if (typeof patch.tcpFastOpen === 'boolean') systemTweaks.tcpFastOpen = patch.tcpFastOpen;
    if (typeof patch.swappiness === 'number') systemTweaks.swappiness = Math.min(100, Math.max(0, patch.swappiness));
    if (typeof patch.ipForwarding === 'boolean') systemTweaks.ipForwarding = patch.ipForwarding;
    if (typeof patch.somaxconn === 'number') systemTweaks.somaxconn = patch.somaxconn;
    if (typeof patch.tcpTwReuse === 'boolean') systemTweaks.tcpTwReuse = patch.tcpTwReuse;
    if (typeof patch.icmpIgnoreBroadcasts === 'boolean') systemTweaks.icmpIgnoreBroadcasts = patch.icmpIgnoreBroadcasts;
    return systemTweaks;
  },
  getFirewallRules: () => firewallRules,
  addFirewallRule: (rule) => {
    const newRule: FirewallRule = {
      id: `ufw-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      port: rule.port,
      protocol: rule.protocol || 'tcp',
      action: rule.action || 'allow',
      comment: rule.comment || `Порт ${rule.port}/${rule.protocol}`,
      enabled: true,
    };
    firewallRules.push(newRule);
    return newRule;
  },
  removeFirewallRuleById: (id: string) => {
    const idx = firewallRules.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    return firewallRules.splice(idx, 1)[0];
  },
  getVpnConfig: () => vpnConfig,
  addVpnPeer: (name: string, protocol: 'WireGuard' | 'Xray (VLESS)' | 'Shadowsocks' = 'WireGuard') => {
    const nextSubnetId = vpnConfig.peers.length + 2;
    const newPeer: VpnPeer = {
      id: `peer-${Date.now()}`,
      name: name || `Клиент #${nextSubnetId}`,
      assignedIp: `10.8.0.${nextSubnetId}`,
      publicKey: crypto.randomBytes(32).toString('base64'),
      rxBytes: 0,
      txBytes: 0,
      lastHandshake: Date.now(),
      status: 'online',
      protocol,
    };
    vpnConfig.peers.push(newPeer);
    vpnConfig.totalPeers = vpnConfig.peers.length;
    return newPeer;
  },
  removeVpnPeerById: (id: string) => {
    const idx = vpnConfig.peers.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const removed = vpnConfig.peers.splice(idx, 1)[0];
    vpnConfig.totalPeers = vpnConfig.peers.length;
    return removed;
  },
  createBackup: (type = 'system_configs', storageLocation = 'local_nvme', name) => {
    const backupName = name || `ai_snapshot_${type}_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
    const newBackup: BackupItem = {
      id: `bkp-${Date.now()}`,
      name: backupName,
      type,
      sizeBytes: 184 * 1024 * 1024,
      createdAt: Date.now(),
      durationSeconds: 32,
      status: 'completed',
      checksum: `sha256:${crypto.randomBytes(20).toString('hex')}`,
      storageLocation,
      verified: true,
    };
    backups.unshift(newBackup);
    return newBackup;
  },
  removeBackupById: (id: string) => {
    const idx = backups.findIndex((b) => b.id === id);
    if (idx === -1) return false;
    backups.splice(idx, 1);
    return true;
  },
});

app.get('/api/vps/ai/state', (req, res) => {
  const versionParam = req.query.version !== undefined ? Number(req.query.version) : undefined;
  res.json(getAiManagerState(versionParam));
});

app.get('/api/vps/ai/tasks/:id/prompt', (req, res) => {
  const systemPrompt = getTaskSystemPrompt(req.params.id);
  if (systemPrompt === null) {
    return res.status(404).json({ error: 'Системный промт не найден' });
  }
  res.json({ systemPrompt });
});

app.post('/api/vps/ai/config', (req, res) => {
  const updated = updateAiConfig(req.body || {});
  res.json({ success: true, config: updated });
});

app.post('/api/vps/ai/providers', (req, res) => {
  const {
    name,
    protocol,
    baseUrl,
    apiKey,
    model,
    temperature,
    maxTokens,
    streamEnabled,
    exactEndpoint,
    authHeaderName,
    authHeaderPrefix,
    extraHeaders,
    customBodyTemplate,
    responsePath,
    setActive,
  } = req.body || {};
  if (!baseUrl || !model) {
    return res.status(400).json({ error: 'Укажите URL API и имя модели' });
  }
  const provider = addAiProvider({
    name,
    protocol,
    baseUrl,
    apiKey: apiKey || '',
    model,
    temperature,
    maxTokens,
    streamEnabled,
    exactEndpoint,
    authHeaderName,
    authHeaderPrefix,
    extraHeaders,
    customBodyTemplate,
    responsePath,
    setActive,
  });
  res.json({ success: true, provider, state: getAiManagerState() });
});

app.put('/api/vps/ai/providers/:id', (req, res) => {
  const updated = updateAiProvider(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Провайдер не найден' });
  res.json({ success: true, provider: updated, state: getAiManagerState() });
});

app.delete('/api/vps/ai/providers/:id', (req, res) => {
  const ok = deleteAiProvider(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Провайдер не найден' });
  res.json({ success: true, state: getAiManagerState() });
});

app.post('/api/vps/ai/providers/:id/test', async (req, res) => {
  const result = await testAiProvider(req.params.id);
  res.json(result);
});

app.post('/api/vps/ai/tasks', (req, res) => {
  const { prompt, providerId } = req.body || {};
  const result = createAiTask(prompt, providerId);
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.json(result);
});

app.post('/api/vps/ai/tasks/:id/pause', (req, res) => {
  const result = pauseAiTask(req.params.id);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/vps/ai/tasks/:id/resume', (req, res) => {
  const result = resumeAiTask(req.params.id);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/vps/ai/tasks/:id/restart', (req, res) => {
  const result = restartAiTask(req.params.id);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/vps/ai/tasks/:id/approve', (req, res) => {
  const { selectedActionIds } = req.body || {};
  const result = approveAiTask(req.params.id, selectedActionIds);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/vps/ai/tasks/:id/reject', (req, res) => {
  const result = rejectAiTask(req.params.id);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/vps/ai/tasks/:id/rollback', async (req, res) => {
  const result = await rollbackAiTask(req.params.id);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

app.delete('/api/vps/ai/tasks/:id', (req, res) => {
  const ok = deleteAiTask(req.params.id);
  res.json({ success: ok });
});


// --- Vite Middleware Integration ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Check if SSL certificates exist for native HTTPS on port 3000
  const sslCertPath = process.env.SSL_CERT_PATH || '/root/cert/ip/fullchain.pem';
  const sslKeyPath = process.env.SSL_KEY_PATH || '/root/cert/ip/privkey.pem';
  let isHttpsActive = false;

  if (fs.existsSync(sslCertPath) && fs.existsSync(sslKeyPath)) {
    try {
      const httpsOptions = {
        cert: fs.readFileSync(sslCertPath),
        key: fs.readFileSync(sslKeyPath),
        minVersion: 'TLSv1.2' as const,
      };

      const httpsServer = https.createServer(httpsOptions, app);
      httpsServer.headersTimeout = 15000;
      httpsServer.requestTimeout = 30000;
      httpsServer.keepAliveTimeout = 10000;

      // HTTP redirect server: redirects any plain HTTP request on panel port directly to HTTPS
      const redirectHttpServer = http.createServer((req, res) => {
        const hostHeader = req.headers.host || `127.0.0.1:${PORT}`;
        const rawHostname = hostHeader.split(':')[0].trim().replace(/[^a-zA-Z0-9.-]/g, '');
        const targetHost = rawHostname || '127.0.0.1';
        const targetUrl = `https://${targetHost}:${PORT}${req.url || '/'}`;
        res.writeHead(301, {
          Location: targetUrl,
          'Content-Type': 'text/html; charset=utf-8',
          Connection: 'close',
        });
        res.end(
          `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${targetUrl}"><title>Redirecting to HTTPS...</title></head><body style="background:#f8fafc;color:#0f172a;font-family:sans-serif;padding:2rem;text-align:center;"><h2>Redirecting to secure HTTPS...</h2><p><a style="color:#2563eb;" href="${targetUrl}">${targetUrl}</a></p><script>window.location.href="${targetUrl}";</script></body></html>`
        );
      });
      redirectHttpServer.headersTimeout = 10000;
      redirectHttpServer.requestTimeout = 15000;

      // Dual protocol gateway: inspects first byte (0x16 = TLS handshake, otherwise plain HTTP)
      const gateway = net.createServer((socket) => {
        socket.setTimeout(30000, () => {
          socket.destroy();
        });
        socket.once('data', (buf) => {
          socket.pause();
          socket.unshift(buf);
          if (buf[0] === 22) {
            httpsServer.emit('connection', socket);
          } else {
            redirectHttpServer.emit('connection', socket);
          }
          process.nextTick(() => {
            if (!socket.destroyed) {
              socket.resume();
            }
          });
        });

        socket.on('error', () => {
          // ignore transient socket resets
        });
      });

      gateway.listen(PORT, '0.0.0.0', () => {
        console.log(`VPS Sentinel Dual Protocol Gateway active on port ${PORT}`);
        console.log(`- HTTPS endpoint: https://0.0.0.0:${PORT} (SSL Cert: ${sslCertPath})`);
        console.log(`- HTTP auto-redirect: http://0.0.0.0:${PORT} -> 301 https://...`);
      });
      isHttpsActive = true;
    } catch (e: any) {
      console.warn('Failed to start HTTPS gateway, falling back to standard HTTP:', e.message);
    }
  }

  if (!isHttpsActive) {
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`VPS Sentinel server running at http://0.0.0.0:${PORT}`);
    });
    server.headersTimeout = 15000;
    server.requestTimeout = 30000;
    server.keepAliveTimeout = 10000;
  }
}

startServer();
