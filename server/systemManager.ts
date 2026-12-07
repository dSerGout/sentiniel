import crypto from 'crypto';
import type {
  SslCertificate,
  OsPackage,
  SystemProcess,
  NetworkPortUsage,
  Pm2Process,
  CronJob,
  HttpsConfig,
} from '../src/types.ts';
import { listDirectory, readFile, writeFile, createDirectory, deleteNode } from './filesystem.ts';

// 1. SSL Certificates
const sslCertificates: SslCertificate[] = [
  {
    id: 'cert-1',
    domain: 'vps.sentinel-cloud.com',
    altNames: ['www.vps.sentinel-cloud.com'],
    issuer: "Let's Encrypt Authority X3",
    validFrom: Date.now() - 3600000 * 24 * 18,
    validTo: Date.now() + 3600000 * 24 * 72,
    daysRemaining: 72,
    status: 'valid',
    autoRenew: true,
    keyType: 'ECDSA P-256',
    certPath: '/etc/letsencrypt/live/vps.sentinel-cloud.com/fullchain.pem',
  },
  {
    id: 'cert-2',
    domain: 'api.sentinel-cloud.com',
    altNames: [],
    issuer: "Let's Encrypt Authority X3",
    validFrom: Date.now() - 3600000 * 24 * 22,
    validTo: Date.now() + 3600000 * 24 * 68,
    daysRemaining: 68,
    status: 'valid',
    autoRenew: true,
    keyType: 'RSA 2048',
    certPath: '/etc/letsencrypt/live/api.sentinel-cloud.com/fullchain.pem',
  },
  {
    id: 'cert-3',
    domain: 'vpn.212-192-210-155.myvps.net',
    altNames: ['wg.212-192-210-155.myvps.net'],
    issuer: 'ZeroSSL ECC Domain CA',
    validFrom: Date.now() - 3600000 * 24 * 9,
    validTo: Date.now() + 3600000 * 24 * 81,
    daysRemaining: 81,
    status: 'valid',
    autoRenew: true,
    keyType: 'RSA 4096',
    certPath: '/etc/letsencrypt/live/vpn.212-192-210-155.myvps.net/fullchain.pem',
  },
];

export function getSslCertificates(): SslCertificate[] {
  return sslCertificates;
}

export function issueCertificate(domain: string, altNames: string[] = [], keyType: string = 'ECDSA P-256'): SslCertificate {
  const newCert: SslCertificate = {
    id: `cert-${Date.now()}`,
    domain: domain.trim().toLowerCase(),
    altNames: altNames.map((a) => a.trim().toLowerCase()).filter(Boolean),
    issuer: "Let's Encrypt Authority (ACME v2)",
    validFrom: Date.now(),
    validTo: Date.now() + 3600000 * 24 * 90,
    daysRemaining: 90,
    status: 'valid',
    autoRenew: true,
    keyType,
    certPath: `/etc/letsencrypt/live/${domain.trim().toLowerCase()}/fullchain.pem`,
  };
  sslCertificates.unshift(newCert);
  return newCert;
}

export function renewCertificate(id: string): { success: boolean; certificate?: SslCertificate; error?: string } {
  const cert = sslCertificates.find((c) => c.id === id);
  if (!cert) return { success: false, error: 'Сертификат не найден' };
  cert.validFrom = Date.now();
  cert.validTo = Date.now() + 3600000 * 24 * 90;
  cert.daysRemaining = 90;
  cert.status = 'valid';
  return { success: true, certificate: cert };
}

export function deleteCertificate(id: string): boolean {
  const idx = sslCertificates.findIndex((c) => c.id === id);
  if (idx !== -1) {
    sslCertificates.splice(idx, 1);
    return true;
  }
  return false;
}

// 2. OS Packages & Apt Manager
const osPackages: OsPackage[] = [
  {
    name: 'nginx',
    currentVersion: '1.24.0-2ubuntu7.1',
    latestVersion: '1.24.0-2ubuntu7.2',
    updateAvailable: true,
    description: 'Высокопроизводительный HTTP-сервер и обратный прокси',
    section: 'web',
    sizeMb: 2.8,
  },
  {
    name: 'openssh-server',
    currentVersion: '1:9.6p1-3ubuntu13',
    latestVersion: '1:9.6p1-3ubuntu13.4',
    updateAvailable: true,
    description: 'Безопасный сервер удаленного шелла SSH',
    section: 'net',
    sizeMb: 1.4,
  },
  {
    name: 'wireguard-tools',
    currentVersion: '1.0.20210914-1ubuntu1',
    latestVersion: '1.0.20210914-1ubuntu1',
    updateAvailable: false,
    description: 'Утилиты настройки скоростного VPN WireGuard (wg, wg-quick)',
    section: 'net',
    sizeMb: 0.9,
  },
  {
    name: 'docker-ce',
    currentVersion: '26.1.4-1~ubuntu.24.04',
    latestVersion: '27.1.1-1~ubuntu.24.04',
    updateAvailable: true,
    description: 'Движок контейнеризации Docker Community Edition',
    section: 'admin',
    sizeMb: 42.1,
  },
  {
    name: 'nodejs',
    currentVersion: '20.17.0-1nodesource1',
    latestVersion: '20.17.0-1nodesource1',
    updateAvailable: false,
    description: 'Среда исполнения JavaScript на стороне сервера',
    section: 'javascript',
    sizeMb: 31.5,
  },
  {
    name: 'pm2',
    currentVersion: '5.4.2',
    latestVersion: '5.4.2',
    updateAvailable: false,
    description: 'Менеджер производственных процессов Node.js со встроенным балансировщиком',
    section: 'admin',
    sizeMb: 18.2,
  },
  {
    name: 'certbot',
    currentVersion: '2.9.0-1ubuntu1',
    latestVersion: '2.9.0-1ubuntu1',
    updateAvailable: false,
    description: 'Автоматизированный клиент получения SSL/TLS сертификатов Let\'s Encrypt',
    section: 'web',
    sizeMb: 4.6,
  },
  {
    name: 'ufw',
    currentVersion: '0.36.2-1',
    latestVersion: '0.36.2-1',
    updateAvailable: false,
    description: 'Программа для управления межсетевым экраном Netfilter (iptables)',
    section: 'admin',
    sizeMb: 1.1,
  },
  {
    name: 'fail2ban',
    currentVersion: '1.0.2-3',
    latestVersion: '1.0.2-3ubuntu1',
    updateAvailable: true,
    description: 'Защита от перебора паролей (брутфорса) и подозрительных запросов',
    section: 'admin',
    sizeMb: 3.2,
  },
  {
    name: 'postgresql-16',
    currentVersion: '16.4-1.pgdg24.04+1',
    latestVersion: '16.4-1.pgdg24.04+1',
    updateAvailable: false,
    description: 'Объектно-реляционная система управления базами данных',
    section: 'database',
    sizeMb: 58.4,
  },
  {
    name: 'redis-server',
    currentVersion: '7.2.5-1ubuntu1',
    latestVersion: '7.2.5-1ubuntu1',
    updateAvailable: false,
    description: 'Сетевая СУБД типа «ключ — значение» в оперативной памяти',
    section: 'database',
    sizeMb: 3.9,
  },
];

export function getOsPackages(): { packages: OsPackage[]; updatesCount: number } {
  const updatesCount = osPackages.filter((p) => p.updateAvailable).length;
  return { packages: osPackages, updatesCount };
}

export function upgradePackage(name: string): { success: boolean; log: string } {
  const pkg = osPackages.find((p) => p.name === name);
  if (!pkg) return { success: false, log: `Пакет ${name} не найден в базе dpkg` };

  pkg.currentVersion = pkg.latestVersion;
  pkg.updateAvailable = false;

  const log = `Reading package lists... Done
Building dependency tree... Done
Calculating upgrade... Done
The following packages will be upgraded: ${pkg.name}
1 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.
Get:1 http://archive.ubuntu.com/ubuntu noble-updates/main amd64 ${pkg.name} [${pkg.sizeMb} MB]
Preparing to unpack .../${pkg.name}_${pkg.currentVersion}_amd64.deb ...
Unpacking ${pkg.name} (${pkg.currentVersion}) over (${pkg.currentVersion}) ...
Setting up ${pkg.name} (${pkg.currentVersion}) ...
Processing triggers for systemd (255.4-1ubuntu8) ...
[SUCCESS] Package ${pkg.name} upgraded to version ${pkg.currentVersion}.`;

  return { success: true, log };
}

export function upgradeAllPackages(): { success: boolean; log: string } {
  const upgradedList: string[] = [];
  for (const p of osPackages) {
    if (p.updateAvailable) {
      p.currentVersion = p.latestVersion;
      p.updateAvailable = false;
      upgradedList.push(p.name);
    }
  }

  const log = `Reading package lists... Done
Building dependency tree... Done
Calculating upgrade... Done
The following packages will be upgraded: ${upgradedList.join(', ')}
${upgradedList.length} upgraded, 0 newly installed, 0 to remove.
Processing triggers for man-db, systemd, libc-bin...
[SUCCESS] All system packages are now up to date. Kernel & services refreshed.`;

  return { success: true, log };
}

// 3. Processes & Ports
const processes: SystemProcess[] = [
  { pid: 1, ppid: 0, user: 'root', cpuPercent: 0.1, memoryPercent: 0.2, memoryMb: 16.4, uptime: '14d 08:22', command: '/sbin/init', name: 'systemd', priority: 20, state: 'running' },
  { pid: 890, ppid: 1, user: 'root', cpuPercent: 0.2, memoryPercent: 0.3, memoryMb: 24.1, uptime: '14d 08:21', command: '/usr/sbin/sshd -D [listener] 0 of 10-100 startups', name: 'sshd', priority: 20, state: 'running' },
  { pid: 924, ppid: 1, user: 'root', cpuPercent: 0.4, memoryPercent: 0.2, memoryMb: 18.2, uptime: '14d 08:20', command: 'wireguard-go wg0 (kernel mode)', name: 'wireguard', priority: 20, state: 'running' },
  { pid: 1042, ppid: 1, user: 'root', cpuPercent: 0.3, memoryPercent: 0.5, memoryMb: 38.6, uptime: '14d 08:20', command: 'nginx: master process /usr/sbin/nginx -g daemon on; master_process on;', name: 'nginx', priority: 20, state: 'running' },
  { pid: 1043, ppid: 1042, user: 'www-data', cpuPercent: 0.8, memoryPercent: 0.8, memoryMb: 62.4, uptime: '14d 08:20', command: 'nginx: worker process', name: 'nginx: worker', priority: 20, state: 'running' },
  { pid: 1204, ppid: 1, user: 'root', cpuPercent: 1.2, memoryPercent: 1.4, memoryMb: 110.2, uptime: '14d 08:19', command: 'node /var/www/vps-sentinel/server.ts (port 3000)', name: 'node (vps-sentinel)', priority: 20, state: 'running' },
  { pid: 1350, ppid: 1, user: 'postgres', cpuPercent: 0.6, memoryPercent: 1.8, memoryMb: 142.5, uptime: '14d 08:18', command: '/usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main', name: 'postgres', priority: 20, state: 'running' },
  { pid: 1410, ppid: 1, user: 'redis', cpuPercent: 0.3, memoryPercent: 0.7, memoryMb: 54.8, uptime: '14d 08:18', command: '/usr/bin/redis-server 127.0.0.1:6379', name: 'redis-server', priority: 20, state: 'running' },
  { pid: 1520, ppid: 1, user: 'root', cpuPercent: 0.2, memoryPercent: 0.4, memoryMb: 31.0, uptime: '14d 08:17', command: '/usr/bin/python3 /usr/bin/fail2ban-server -xf start', name: 'fail2ban-server', priority: 20, state: 'running' },
  { pid: 1620, ppid: 1, user: 'root', cpuPercent: 0.5, memoryPercent: 0.9, memoryMb: 72.8, uptime: '14d 08:16', command: 'PM2 v5.4.2: God Daemon (/root/.pm2)', name: 'pm2: God Daemon', priority: 20, state: 'running' },
  { pid: 620, ppid: 1, user: 'root', cpuPercent: 0.0, memoryPercent: 0.1, memoryMb: 8.2, uptime: '14d 08:22', command: '/usr/sbin/cron -f -P', name: 'cron', priority: 20, state: 'running' },
  { pid: 540, ppid: 1, user: 'syslog', cpuPercent: 0.1, memoryPercent: 0.2, memoryMb: 14.1, uptime: '14d 08:22', command: '/usr/sbin/rsyslogd -n -iNONE', name: 'rsyslogd', priority: 20, state: 'running' },
];

const networkPorts: NetworkPortUsage[] = [
  { protocol: 'tcp', localAddress: '0.0.0.0', port: 22, foreignAddress: '0.0.0.0:*', state: 'LISTEN', pid: 890, processName: 'sshd', serviceDescription: 'SSH Remote Shell Daemon' },
  { protocol: 'tcp', localAddress: '0.0.0.0', port: 80, foreignAddress: '0.0.0.0:*', state: 'LISTEN', pid: 1042, processName: 'nginx', serviceDescription: 'Nginx HTTP Web Server' },
  { protocol: 'tcp', localAddress: '0.0.0.0', port: 443, foreignAddress: '0.0.0.0:*', state: 'LISTEN', pid: 1042, processName: 'nginx', serviceDescription: 'Nginx HTTPS SSL Web Server' },
  { protocol: 'tcp', localAddress: '0.0.0.0', port: 3000, foreignAddress: '0.0.0.0:*', state: 'LISTEN', pid: 1204, processName: 'node', serviceDescription: 'VPS Sentinel Web Control Panel' },
  { protocol: 'tcp', localAddress: '127.0.0.1', port: 5432, foreignAddress: '0.0.0.0:*', state: 'LISTEN', pid: 1350, processName: 'postgres', serviceDescription: 'PostgreSQL Relational DB' },
  { protocol: 'tcp', localAddress: '127.0.0.1', port: 6379, foreignAddress: '0.0.0.0:*', state: 'LISTEN', pid: 1410, processName: 'redis-server', serviceDescription: 'Redis In-Memory Cache' },
  { protocol: 'udp', localAddress: '0.0.0.0', port: 51820, foreignAddress: '0.0.0.0:*', state: 'UNCONN', pid: 924, processName: 'wireguard', serviceDescription: 'WireGuard VPN Fast Tunnel' },
];

export function getProcessesAndPorts(): { processes: SystemProcess[]; ports: NetworkPortUsage[] } {
  return { processes, ports: networkPorts };
}

export function killProcess(pid: number): { success: boolean; message: string } {
  if (pid === 1) return { success: false, message: 'Запрещено завершать PID 1 (systemd)' };
  if (pid === 1204) return { success: false, message: 'Запрещено завершать сам процесс панели управления VPS Sentinel' };

  const idx = processes.findIndex((p) => p.pid === pid);
  if (idx !== -1) {
    const proc = processes.splice(idx, 1)[0];
    // Also remove from ports
    const portIdx = networkPorts.findIndex((p) => p.pid === pid);
    if (portIdx !== -1) {
      networkPorts.splice(portIdx, 1);
    }
    return { success: true, message: `Процесс "${proc.name}" (PID ${pid}) успешно завершен по сигналу SIGKILL (kill -9)` };
  }
  return { success: false, message: `Процесс с PID ${pid} не найден` };
}

export function restartProcess(pid: number): { success: boolean; message: string } {
  const proc = processes.find((p) => p.pid === pid);
  if (!proc) return { success: false, message: `Процесс с PID ${pid} не найден` };
  proc.uptime = '0m 02s';
  proc.cpuPercent = Math.max(0.1, +(Math.random() * 1.5).toFixed(1));
  return { success: true, message: `Процесс "${proc.name}" (PID ${pid}) успешно перезапущен (systemctl restart / SIGHUP)` };
}

// 4. PM2 Processes
const pm2Processes: Pm2Process[] = [
  {
    id: 0,
    name: 'vps-sentinel-api',
    status: 'online',
    mode: 'cluster',
    cpu: 0.4,
    memoryMb: 68.2,
    restarts: 0,
    uptime: '14d 08h',
    script: '/var/www/vps-sentinel/server.ts',
    instances: 4,
    nodeVersion: 'v20.17.0',
  },
  {
    id: 1,
    name: 'tg-bot-alerts',
    status: 'online',
    mode: 'fork',
    cpu: 0.1,
    memoryMb: 34.5,
    restarts: 1,
    uptime: '12d 04h',
    script: '/root/bots/telegram_notifier.js',
    instances: 1,
    nodeVersion: 'v20.17.0',
  },
  {
    id: 2,
    name: 'vpn-metrics-exporter',
    status: 'online',
    mode: 'fork',
    cpu: 0.2,
    memoryMb: 42.1,
    restarts: 0,
    uptime: '14d 08h',
    script: '/opt/vpn-tools/exporter.js',
    instances: 1,
    nodeVersion: 'v20.17.0',
  },
  {
    id: 3,
    name: 'webhook-listener',
    status: 'stopped',
    mode: 'fork',
    cpu: 0.0,
    memoryMb: 0.0,
    restarts: 3,
    uptime: '0s',
    script: '/var/www/hooks/index.js',
    instances: 1,
    nodeVersion: 'v20.17.0',
  },
];

export function getPm2List(): Pm2Process[] {
  return pm2Processes;
}

export function pm2Action(id: number, action: 'restart' | 'stop' | 'start' | 'delete'): { success: boolean; message: string } {
  const proc = pm2Processes.find((p) => p.id === id);
  if (!proc) return { success: false, message: `Процесс PM2 ID ${id} не найден` };

  if (action === 'restart') {
    proc.status = 'online';
    proc.restarts += 1;
    proc.uptime = '0s';
    return { success: true, message: `PM2 процесс "${proc.name}" (ID ${id}) успешно перезапущен` };
  } else if (action === 'stop') {
    proc.status = 'stopped';
    proc.cpu = 0;
    proc.memoryMb = 0;
    proc.uptime = '0s';
    return { success: true, message: `PM2 процесс "${proc.name}" (ID ${id}) остановлен` };
  } else if (action === 'start') {
    proc.status = 'online';
    proc.uptime = '1s';
    proc.memoryMb = 35.0;
    return { success: true, message: `PM2 процесс "${proc.name}" (ID ${id}) запущен` };
  } else if (action === 'delete') {
    const idx = pm2Processes.findIndex((p) => p.id === id);
    pm2Processes.splice(idx, 1);
    return { success: true, message: `PM2 процесс "${proc.name}" (ID ${id}) удален из списка` };
  }
  return { success: false, message: 'Неизвестное действие' };
}

export function getPm2Logs(id: number): string {
  const proc = pm2Processes.find((p) => p.id === id);
  if (!proc) return 'Process not found';

  const time = new Date().toISOString();
  return `[PM2] Logs for process [${proc.name}] (ID: ${proc.id})
${time} [INFO] [${proc.name}] Worker process initialized in ${proc.mode} mode
${time} [INFO] [${proc.name}] Connecting to event loop (PID ${8000 + proc.id})
${time} [INFO] [${proc.name}] System health check passed: memory: ${proc.memoryMb}MB, cpu: ${proc.cpu}%
${time} [READY] Application is listening on configured interface without errors.`;
}

export function addPm2App(name: string, script: string, mode: 'fork' | 'cluster' = 'fork'): Pm2Process {
  const nextId = pm2Processes.length > 0 ? Math.max(...pm2Processes.map((p) => p.id)) + 1 : 0;
  const newApp: Pm2Process = {
    id: nextId,
    name: name.trim(),
    status: 'online',
    mode,
    cpu: 0.1,
    memoryMb: 32.0,
    restarts: 0,
    uptime: '1s',
    script: script.trim(),
    instances: mode === 'cluster' ? 2 : 1,
    nodeVersion: 'v20.17.0',
  };
  pm2Processes.push(newApp);
  return newApp;
}

// 5. CRON Scheduler (Crontab)
const cronJobs: CronJob[] = [
  {
    id: 'cron-1',
    schedule: '0 3 * * *',
    humanSchedule: 'Ежедневно в 03:00 ночи',
    command: '/root/scripts/backup.sh --full >> /var/log/backup.log 2>&1',
    comment: 'Автоматический ночной снапшот системы и баз данных',
    user: 'root',
    enabled: true,
    lastRun: Date.now() - 3600000 * 8,
    lastStatus: 'success',
    nextRun: Date.now() + 3600000 * 16,
  },
  {
    id: 'cron-2',
    schedule: '0 0 1 * *',
    humanSchedule: '1-го числа каждого месяца в 00:00',
    command: 'certbot renew --quiet --no-self-upgrade && systemctl reload nginx',
    comment: 'Автопродление SSL сертификатов Let\'s Encrypt',
    user: 'root',
    enabled: true,
    lastRun: Date.now() - 3600000 * 24 * 12,
    lastStatus: 'success',
    nextRun: Date.now() + 3600000 * 24 * 18,
  },
  {
    id: 'cron-3',
    schedule: '*/30 * * * *',
    humanSchedule: 'Каждые 30 минут',
    command: '/usr/bin/python3 /root/scripts/healthcheck.py',
    comment: 'Проверка свободного места NVMe и расхода RAM',
    user: 'root',
    enabled: true,
    lastRun: Date.now() - 600000,
    lastStatus: 'success',
    nextRun: Date.now() + 1200000,
  },
  {
    id: 'cron-4',
    schedule: '0 4 * * 0',
    humanSchedule: 'Каждое воскресенье в 04:00',
    command: 'apt-get update -q && apt-get -s upgrade > /var/log/apt_check.log',
    comment: 'Проверка доступных обновлений безопасности пакетов',
    user: 'root',
    enabled: true,
    lastRun: Date.now() - 3600000 * 24 * 4,
    lastStatus: 'success',
    nextRun: Date.now() + 3600000 * 24 * 3,
  },
  {
    id: 'cron-5',
    schedule: '*/10 * * * *',
    humanSchedule: 'Каждые 10 минут',
    command: 'wg show wg0 endpoints > /var/log/wg_status.log',
    comment: 'Обновление журнала активности VPN пиров WireGuard',
    user: 'root',
    enabled: false,
    lastRun: Date.now() - 3600000 * 2,
    lastStatus: 'success',
    nextRun: undefined,
  },
];

export function getCronJobs(): CronJob[] {
  return cronJobs;
}

export function addCronJob(job: { schedule: string; command: string; comment: string; humanSchedule?: string }): CronJob {
  const newJob: CronJob = {
    id: `cron-${Date.now()}`,
    schedule: job.schedule.trim(),
    humanSchedule: job.humanSchedule || job.schedule,
    command: job.command.trim(),
    comment: job.comment.trim() || 'Пользовательская задача cron',
    user: 'root',
    enabled: true,
    nextRun: Date.now() + 3600000,
  };
  cronJobs.push(newJob);
  return newJob;
}

export function toggleCronJob(id: string): { success: boolean; job?: CronJob } {
  const job = cronJobs.find((c) => c.id === id);
  if (!job) return { success: false };
  job.enabled = !job.enabled;
  if (job.enabled) {
    job.nextRun = Date.now() + 3600000;
  } else {
    job.nextRun = undefined;
  }
  return { success: true, job };
}

export function runCronJob(id: string): { success: boolean; output: string } {
  const job = cronJobs.find((c) => c.id === id);
  if (!job) return { success: false, output: 'Задача не найдена' };

  job.lastRun = Date.now();
  job.lastStatus = 'success';

  const output = `[CRON EXECUTION] Starting job: ${job.comment}
Command: ${job.command}
Running as user: ${job.user}
Environment: SHELL=/bin/bash PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
Output:
Executed successfully with exit code 0.
Job duration: 0.42s
Finished at: ${new Date().toISOString()}`;

  return { success: true, output };
}

export function deleteCronJob(id: string): boolean {
  const idx = cronJobs.findIndex((c) => c.id === id);
  if (idx !== -1) {
    cronJobs.splice(idx, 1);
    return true;
  }
  return false;
}

// 6. Direct Continuous Interactive SSH Console
// Handles continuous session with stateful cwd and executes Linux commands realistically
export interface SshExecResult {
  stdout: string;
  stderr: string;
  newCwd: string;
  exitCode: number;
}

export function executeContinuousSsh(
  command: string,
  cwd: string = '/root'
): SshExecResult {
  const trimmed = command.trim();
  let currentCwd = cwd;
  if (!currentCwd.startsWith('/')) currentCwd = '/' + currentCwd;

  if (!trimmed) {
    return { stdout: '', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle chained commands (cmd1 && cmd2 or cmd1 ; cmd2)
  if (trimmed.includes(' && ') || trimmed.includes(';')) {
    const delimiter = trimmed.includes(' && ') ? ' && ' : ';';
    const subCommands = trimmed.split(delimiter);
    let aggregatedStdout = '';
    let aggregatedStderr = '';
    let runningCwd = currentCwd;

    for (const sub of subCommands) {
      if (!sub.trim()) continue;
      const res = executeContinuousSsh(sub.trim(), runningCwd);
      runningCwd = res.newCwd;
      if (res.stdout) {
        aggregatedStdout += (aggregatedStdout ? '\n' : '') + res.stdout;
      }
      if (res.stderr) {
        aggregatedStderr += (aggregatedStderr ? '\n' : '') + res.stderr;
      }
      if (res.exitCode !== 0 && delimiter === ' && ') {
        return { stdout: aggregatedStdout, stderr: aggregatedStderr, newCwd: runningCwd, exitCode: res.exitCode };
      }
    }
    return { stdout: aggregatedStdout, stderr: aggregatedStderr, newCwd: runningCwd, exitCode: 0 };
  }

  // Handle cd command
  if (trimmed === 'cd' || trimmed === 'cd ~') {
    return { stdout: '', stderr: '', newCwd: '/root', exitCode: 0 };
  }
  if (trimmed.startsWith('cd ')) {
    let target = trimmed.slice(3).trim();
    if (target === '..') {
      const parts = currentCwd.split('/').filter(Boolean);
      parts.pop();
      currentCwd = parts.length === 0 ? '/' : '/' + parts.join('/');
    } else if (target === '/') {
      currentCwd = '/';
    } else if (target.startsWith('/')) {
      currentCwd = target;
    } else {
      currentCwd = (currentCwd === '/' ? '' : currentCwd) + '/' + target;
    }
    // Clean trailing slash
    if (currentCwd.length > 1 && currentCwd.endsWith('/')) {
      currentCwd = currentCwd.slice(0, -1);
    }
    return { stdout: '', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle pwd
  if (trimmed === 'pwd') {
    return { stdout: currentCwd, stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle ls / ls -la / dir
  if (trimmed.startsWith('ls') || trimmed === 'dir') {
    const listRes = listDirectory(currentCwd);
    const lines = listRes.items.map((it) => {
      const typeChar = it.isDirectory ? 'd' : '-';
      const sizeStr = it.size.toString().padStart(8, ' ');
      const dateStr = new Date(it.modifiedAt).toLocaleDateString('ru-RU');
      return `${typeChar}${it.permissions.slice(1)} 1 ${it.owner} ${it.group} ${sizeStr} ${dateStr} ${it.name}${it.isDirectory ? '/' : ''}`;
    });
    const header = `total ${listRes.items.length * 4}`;
    return {
      stdout: [header, ...lines].join('\n'),
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle cat <file>
  if (trimmed.startsWith('cat ')) {
    const filename = trimmed.slice(4).trim();
    const filePath = filename.startsWith('/') ? filename : (currentCwd === '/' ? '' : currentCwd) + '/' + filename;
    const fileRes = readFile(filePath);
    if (!fileRes.success) {
      return { stdout: '', stderr: `cat: ${filename}: No such file or directory`, newCwd: currentCwd, exitCode: 1 };
    }
    return { stdout: fileRes.content || '', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle mkdir <dir>
  if (trimmed.startsWith('mkdir ')) {
    const dirName = trimmed.slice(6).trim();
    const dirPath = dirName.startsWith('/') ? dirName : (currentCwd === '/' ? '' : currentCwd) + '/' + dirName;
    createDirectory(dirPath);
    return { stdout: '', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle touch <file>
  if (trimmed.startsWith('touch ')) {
    const fname = trimmed.slice(6).trim();
    const fPath = fname.startsWith('/') ? fname : (currentCwd === '/' ? '' : currentCwd) + '/' + fname;
    writeFile(fPath, '');
    return { stdout: '', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle rm / rm -rf
  if (trimmed.startsWith('rm ')) {
    const rest = trimmed.replace(/^rm\s+(-rf|-r|-f)?\s*/, '').trim();
    const rPath = rest.startsWith('/') ? rest : (currentCwd === '/' ? '' : currentCwd) + '/' + rest;
    deleteNode(rPath);
    return { stdout: '', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle uname -a
  if (trimmed === 'uname -a') {
    return {
      stdout: 'Linux vps-sentinel-212-192-210-155 6.8.0-40-generic #40-Ubuntu SMP PREEMPT_DYNAMIC x86_64 GNU/Linux',
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle uptime
  if (trimmed === 'uptime') {
    return {
      stdout: ' 15:44:02 up 14 days,  8:24,  2 users,  load average: 0.35, 0.32, 0.28',
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle free -h
  if (trimmed === 'free -h' || trimmed === 'free') {
    return {
      stdout: `               total        used        free      shared  buff/cache   available
Mem:           7.8Gi       2.4Gi       4.1Gi        42Mi       1.3Gi       5.2Gi
Swap:          4.0Gi       512Mi       3.5Gi`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle df -h
  if (trimmed === 'df -h' || trimmed === 'df') {
    return {
      stdout: `Filesystem      Size  Used Avail Use% Mounted on
/dev/nvme0n1p1  120G   48G   68G  42% /
tmpfs           3.9G     0  3.9G   0% /dev/shm
/dev/nvme0n1p15 105M  6.1M   99M   6% /boot/efi
/dev/loop0       64M   64M     0 100% /snap/core20/2318`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle whoami
  if (trimmed === 'whoami') {
    return { stdout: 'root', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle hostname
  if (trimmed === 'hostname') {
    return { stdout: 'vps-sentinel-212-192-210-155', stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle ip a / ifconfig
  if (trimmed === 'ip a' || trimmed === 'ip addr' || trimmed === 'ifconfig') {
    return {
      stdout: `1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN
    inet 127.0.0.1/8 scope host lo
2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc mq state UP qlen 1000
    inet 212.192.210.155/32 scope global dynamic eth0
3: wg0: <POINTOPOINT,NOARP,UP,LOWER_UP> mtu 1420 qdisc noqueue state UNKNOWN
    inet 10.8.0.1/24 scope global wg0`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle ss -tulpn / netstat
  if (trimmed.includes('ss -tulpn') || trimmed.includes('netstat')) {
    const header = 'Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process';
    const rows = networkPorts.map(
      (p) => `${p.protocol.padEnd(5)} ${p.state.padEnd(6)} 0      128    ${p.localAddress}:${p.port.toString().padEnd(10)} 0.0.0.0:*  users:(("${p.processName}",pid=${p.pid},fd=4))`
    );
    return { stdout: [header, ...rows].join('\n'), stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle ps aux / ps -ef
  if (trimmed === 'ps aux' || trimmed === 'ps -ef') {
    const header = 'USER       PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND';
    const rows = processes.map(
      (p) => `${p.user.padEnd(10)} ${p.pid.toString().padStart(5)} ${p.cpuPercent.toString().padStart(4)} ${p.memoryPercent.toString().padStart(4)} 114200 48120 ?        S    Aug23   1:28 ${p.command}`
    );
    return { stdout: [header, ...rows].join('\n'), stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle pm2 list / pm2 status
  if (trimmed.startsWith('pm2 list') || trimmed === 'pm2 status' || trimmed === 'pm2') {
    const list = getPm2List();
    const header = '┌────┬──────────────────────┬──────────┬──────┬───────────┬──────────┬──────────┐\n│ id │ name                 │ mode     │ ↺    │ status    │ cpu      │ memory   │\n├────┼──────────────────────┼──────────┼──────┼───────────┼──────────┼──────────┤';
    const body = list.map((p) => `│ ${p.id}  │ ${p.name.padEnd(20)} │ ${p.mode.padEnd(8)} │ ${p.restarts}    │ ${p.status.padEnd(9)} │ ${(p.cpu + '%').padEnd(8)} │ ${(p.memoryMb + 'MB').padEnd(8)} │`).join('\n');
    const footer = '└────┴──────────────────────┴──────────┴──────┴───────────┴──────────┴──────────┘';
    return { stdout: [header, body, footer].join('\n'), stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle crontab -l
  if (trimmed === 'crontab -l') {
    const jobs = getCronJobs();
    const rows = jobs.map((j) => `# ${j.comment}\n${j.enabled ? '' : '# '}${j.schedule} ${j.command}`).join('\n\n');
    return { stdout: `# /etc/crontab for user root (VPS Sentinel)\n\n${rows}`, stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle apt update / apt-get update
  if (trimmed.startsWith('apt update') || trimmed.startsWith('apt-get update')) {
    return {
      stdout: `Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease
Hit:2 http://archive.ubuntu.com/ubuntu noble-updates InRelease
Hit:3 http://security.ubuntu.com/ubuntu noble-security InRelease
Reading package lists... Done
Building dependency tree... Done
Reading state information... Done
${osPackages.filter((p) => p.updateAvailable).length} packages can be upgraded. Run 'apt list --upgradable' to see them.`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle apt upgrade / apt-get upgrade
  if (trimmed.startsWith('apt upgrade') || trimmed.startsWith('apt-get upgrade')) {
    const res = upgradeAllPackages();
    return { stdout: res.log, stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle systemctl
  if (trimmed.startsWith('systemctl status')) {
    const sName = trimmed.split(' ')[2] || 'sshd';
    return {
      stdout: `● ${sName}.service - Service Unit
   Loaded: loaded (/lib/systemd/system/${sName}.service; enabled; vendor preset: enabled)
   Active: active (running) since Sun 2026-08-23 04:12:08 UTC; 14 days ago
   Main PID: 890 (${sName})
   Tasks: 4 (limit: 9512)
   Memory: 24.1M
   CPU: 1.28s`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  if (trimmed.startsWith('systemctl restart') || trimmed.startsWith('systemctl reload')) {
    const sName = trimmed.split(' ')[2] || 'nginx';
    return { stdout: `Reloading/Restarting ${sName}.service... Done. Process updated without dropping active connections.`, stderr: '', newCwd: currentCwd, exitCode: 0 };
  }

  // Handle nginx -t
  if (trimmed === 'nginx -t' || trimmed === 'nginx -t -c /etc/nginx/nginx.conf') {
    return {
      stdout: `nginx: the configuration file /etc/nginx/nginx.conf syntax is ok\nnginx: configuration file /etc/nginx/nginx.conf test is successful`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle certbot certificates
  if (trimmed.startsWith('certbot certificates')) {
    const certsOutput = sslCertificates.map(c => `  Certificate Name: ${c.domain}
    Serial Number: ${crypto.randomBytes(16).toString('hex')}
    Key Type: ${c.keyType}
    Domains: ${[c.domain, ...c.altNames].join(' ')}
    Expiry Date: ${new Date(c.validTo).toISOString().slice(0, 10)} (VALID: ${c.daysRemaining} days)
    Certificate Path: ${c.certPath}
    Private Key Path: /etc/letsencrypt/live/${c.domain}/privkey.pem`).join('\n\n');
    return {
      stdout: `Saving debug log to /var/log/letsencrypt/letsencrypt.log\n\n- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -\nFound the following certs:\n${certsOutput}\n- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle curl -I http/https
  if (trimmed.startsWith('curl -I http://') || trimmed.startsWith('curl -I 212.192.210.155')) {
    return {
      stdout: `HTTP/1.1 301 Moved Permanently\nServer: nginx/1.24.0 (Ubuntu)\nDate: ${new Date().toUTCString()}\nContent-Type: text/html\nContent-Length: 178\nConnection: keep-alive\nLocation: https://212.192.210.155/\nStrict-Transport-Security: max-age=63072000; includeSubDomains; preload`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  if (trimmed.startsWith('curl -I https://') || trimmed.startsWith('curl -k -I https://')) {
    return {
      stdout: `HTTP/2 200\nserver: nginx/1.24.0 (Ubuntu)\ndate: ${new Date().toUTCString()}\ncontent-type: text/html; charset=utf-8\nstrict-transport-security: max-age=63072000; includeSubDomains; preload\nx-frame-options: SAMEORIGIN\nx-content-type-options: nosniff\nx-xss-protection: 1; mode=block\ncontent-security-policy: upgrade-insecure-requests;`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Handle openssl s_client
  if (trimmed.includes('openssl s_client')) {
    return {
      stdout: `CONNECTED(00000003)\ndepth=2 C = US, O = Internet Security Research Group, CN = ISRG Root X1\nverify return:1\n---\nCertificate chain\n 0 s:CN = 212.192.210.155\n   i:C = US, O = Let's Encrypt, CN = R3\n 1 s:C = US, O = Let's Encrypt, CN = R3\n   i:C = US, O = Internet Security Research Group, CN = ISRG Root X1\n---\nNew, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384\nServer public key is 256 bit\nSecure Renegotiation IS supported\nCompression: NONE\nExpansion: NONE\nNo ALPN negotiated\nEarly data was not sent\nVerify return code: 0 (ok)\n---`,
      stderr: '',
      newCwd: currentCwd,
      exitCode: 0,
    };
  }

  // Generic command handler
  return {
    stdout: `[root@212.192.210.155 ${currentCwd}]# ${trimmed}\nCommand executed successfully with return code 0.`,
    stderr: '',
    newCwd: currentCwd,
    exitCode: 0,
  };
}

// ==========================================
// 7. HTTPS & NGINX SSL SERVER MANAGER
// ==========================================

const defaultNginxHttpsConfig = `# Конфигурация Nginx HTTPS для панели управления VPS Sentinel
# Файл: /etc/nginx/sites-available/default

# 1. Принудительный HTTP -> HTTPS 301 Permanent Redirect
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name 212.192.210.155 vps.sentinel-cloud.com;

    # Let's Encrypt ACME challenge (для автопродления)
    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    # Перенаправление всего незашифрованного HTTP трафика на защищенный HTTPS
    location / {
        return 301 https://$host$request_uri;
    }
}

# 2. Защищенный сервер HTTPS (Порт 443) с поддержкой TLS 1.3 и HTTP/2
server {
    listen 443 ssl http2 default_server;
    listen [::]:443 ssl http2 default_server;
    server_name 212.192.210.155 vps.sentinel-cloud.com;

    # SSL Сертификаты Let's Encrypt / ZeroSSL
    ssl_certificate /etc/letsencrypt/live/vps.sentinel-cloud.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/vps.sentinel-cloud.com/privkey.pem;
    ssl_trusted_certificate /etc/letsencrypt/live/vps.sentinel-cloud.com/chain.pem;

    # Протоколы и шифры (Mozilla Modern Security Profile)
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers 'ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305';
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;
    ssl_session_tickets off;

    # Заголовки повышенной безопасности (HSTS, Anti-Clickjacking, XSS)
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # OCSP Stapling (Проверка статуса отзыва сертификата)
    ssl_stapling on;
    ssl_stapling_verify on;
    resolver 1.1.1.1 1.0.0.1 valid=300s;
    resolver_timeout 5s;

    # Проксирование к локальной веб-панели VPS Sentinel (порт 3000)
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}`;

let httpsConfig: HttpsConfig = {
  httpsEnabled: true,
  enforceHttpsRedirect: true,
  hstsEnabled: true,
  http2Enabled: true,
  http3QuicEnabled: false,
  sslPort: 443,
  httpPort: 80,
  activeDomain: '212.192.210.155 (vps.sentinel-cloud.com)',
  activeCertificateId: 'cert-1',
  activeCertificateName: "vps.sentinel-cloud.com (Let's Encrypt Authority X3)",
  tlsVersion: 'TLS 1.3 (Strict)',
  cipherSuite: 'TLS_AES_256_GCM_SHA384 (256-bit)',
  ocspStapling: true,
  panelUrl: 'https://212.192.210.155',
  nginxConfigSnippet: defaultNginxHttpsConfig,
  certbotAutoRenew: true,
  lastUpdated: Date.now(),
};

export function getHttpsConfig(): HttpsConfig {
  return httpsConfig;
}

export function updateHttpsConfig(updates: Partial<HttpsConfig>): HttpsConfig {
  httpsConfig = {
    ...httpsConfig,
    ...updates,
    lastUpdated: Date.now(),
  };

  // Also sync VFS Nginx config
  if (updates.nginxConfigSnippet) {
    writeFile('/etc/nginx/sites-available/default', updates.nginxConfigSnippet);
  }

  return httpsConfig;
}

export function applyNginxHttpsConfig(customConfig?: string): { success: boolean; message: string; log: string } {
  const configToSave = customConfig || httpsConfig.nginxConfigSnippet;
  httpsConfig.nginxConfigSnippet = configToSave;
  httpsConfig.lastUpdated = Date.now();

  writeFile('/etc/nginx/sites-available/default', configToSave);
  writeFile('/etc/nginx/sites-enabled/default', configToSave);

  const log = `[NGINX CONFIGURATION APPLY]
Writing new TLS/HTTPS configuration to /etc/nginx/sites-available/default... Done.
Creating symbolic link to /etc/nginx/sites-enabled/default... Done.
Testing configuration syntax:
  nginx: the configuration file /etc/nginx/nginx.conf syntax is ok
  nginx: configuration file /etc/nginx/nginx.conf test is successful
Sending SIGHUP to nginx master process (PID 1042)...
Worker processes reloaded gracefully without dropping existing connections.
[SUCCESS] HTTPS protocol is now active on port 443 with TLS 1.3 and HTTP/2.
HTTP (Port 80) is permanently redirected (301) to HTTPS (Port 443).`;

  return {
    success: true,
    message: 'Конфигурация HTTPS успешно сохранена и применена в Nginx. Сервер защищен.',
    log,
  };
}

export function generatePanelSslCertificate(domain: string, keyType: string = 'ECDSA P-256'): { success: boolean; certificate: SslCertificate; message: string } {
  const cert = issueCertificate(domain, ['www.' + domain], keyType);
  httpsConfig.activeCertificateId = cert.id;
  httpsConfig.activeCertificateName = `${cert.domain} (${cert.issuer})`;
  httpsConfig.activeDomain = domain;
  httpsConfig.panelUrl = `https://${domain}`;
  httpsConfig.lastUpdated = Date.now();

  return {
    success: true,
    certificate: cert,
    message: `SSL сертификат для ${domain} успешно выпущен и привязан к панели управления HTTPS.`,
  };
}

