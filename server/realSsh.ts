import type { Client, SFTPWrapper } from 'ssh2';
import type { FileItem } from '../src/types.ts';

// Dynamic lazy loader for ssh2 to prevent module-not-found crash on startup when running locally on VPS
let Ssh2ClientClass: any = null;

function getSsh2ClientConstructor(): any {
  if (Ssh2ClientClass) return Ssh2ClientClass;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ssh2Mod = require('ssh2');
    Ssh2ClientClass = ssh2Mod.Client || ssh2Mod.default?.Client || ssh2Mod;
    return Ssh2ClientClass;
  } catch (err: any) {
    throw new Error(
      `Модуль 'ssh2' не найден в node_modules: ${err?.message}. Для локального выполнения команд на VPS используйте прямой доступ без SSH-демона.`
    );
  }
}

export interface SshHostConfig {
  host: string;
  port: number;
  username: string;
  password?: string;
  privateKey?: string;
}

let currentSshConfig: SshHostConfig = {
  host: process.env.VPS_SSH_HOST || '127.0.0.1',
  port: Number(process.env.VPS_SSH_PORT) || 22,
  username: process.env.VPS_SSH_USER || 'root',
  password: process.env.VPS_SSH_PASSWORD || '',
};

let activeClient: Client | null = null;
let activeSftp: SFTPWrapper | null = null;
let isConnecting = false;
let lastConnectedTime = 0;

export function setSshCredentials(config: Partial<SshHostConfig>) {
  currentSshConfig = { ...currentSshConfig, ...config };
  disconnectSsh();
}

export function getSshCredentials(): SshHostConfig {
  return { ...currentSshConfig };
}

function disconnectSsh() {
  if (activeSftp) {
    try {
      activeSftp.end();
    } catch {
      // ignore
    }
    activeSftp = null;
  }
  if (activeClient) {
    try {
      activeClient.end();
    } catch {
      // ignore
    }
    activeClient = null;
  }
  isConnecting = false;
}

export function getSshClient(): Promise<Client> {
  return new Promise((resolve, reject) => {
    if (activeClient && lastConnectedTime > Date.now() - 300000) {
      return resolve(activeClient);
    }

    if (isConnecting) {
      const interval = setInterval(() => {
        if (activeClient) {
          clearInterval(interval);
          resolve(activeClient);
        }
      }, 200);
      setTimeout(() => {
        clearInterval(interval);
        reject(new Error('Превышено время ожидания подключения SSH'));
      }, 10000);
      return;
    }

    isConnecting = true;
    let client: Client;
    try {
      const ClientConstructor = getSsh2ClientConstructor();
      client = new ClientConstructor();
    } catch (err) {
      isConnecting = false;
      return reject(err);
    }

    client.on('ready', () => {
      activeClient = client;
      isConnecting = false;
      lastConnectedTime = Date.now();
      resolve(client);
    });

    client.on('error', (err) => {
      isConnecting = false;
      activeClient = null;
      activeSftp = null;
      reject(err);
    });

    client.on('close', () => {
      activeClient = null;
      activeSftp = null;
      isConnecting = false;
    });

    client.connect({
      host: currentSshConfig.host,
      port: currentSshConfig.port,
      username: currentSshConfig.username,
      password: currentSshConfig.password,
      readyTimeout: 10000,
      keepaliveInterval: 10000,
      keepaliveCountMax: 3,
    });
  });
}

export async function getSftpSession(): Promise<SFTPWrapper> {
  if (activeSftp) return activeSftp;
  const client = await getSshClient();
  return new Promise((resolve, reject) => {
    client.sftp((err, sftp) => {
      if (err) return reject(err);
      activeSftp = sftp;
      resolve(sftp);
    });
  });
}

/**
 * Execute real command on the remote VPS terminal with directory retention
 */
export async function executeRealSshCommand(
  command: string,
  cwd: string = '/root'
): Promise<{ stdout: string; stderr: string; output: string; newCwd: string; exitCode: number }> {
  const client = await getSshClient();

  return new Promise((resolve) => {
    const safeCwd = cwd || '/root';
    const cwdMarker = '__VPS_CWD_MARKER__';
    // Wrap command in bash to handle aliases, pipes, cd, environment variables
    const wrappedScript = `cd ${JSON.stringify(safeCwd)} 2>/dev/null || cd /root; ${command}; __EC=$?; echo -n "${cwdMarker}"; pwd; exit $__EC`;

    client.exec(`/bin/bash -c ${JSON.stringify(wrappedScript)}`, (err, stream) => {
      if (err) {
        return resolve({
          stdout: '',
          stderr: err.message,
          output: `Ошибка выполнения SSH: ${err.message}`,
          newCwd: safeCwd,
          exitCode: 1,
        });
      }

      let stdoutRaw = '';
      let stderrRaw = '';
      let exitCode = 0;

      stream.on('data', (data: Buffer) => {
        stdoutRaw += data.toString('utf8');
      });

      stream.stderr.on('data', (data: Buffer) => {
        stderrRaw += data.toString('utf8');
      });

      stream.on('close', (code: number) => {
        exitCode = code || 0;
        let newCwd = safeCwd;
        let finalStdout = stdoutRaw;

        if (stdoutRaw.includes(cwdMarker)) {
          const parts = stdoutRaw.split(cwdMarker);
          finalStdout = parts[0];
          newCwd = (parts[1] || safeCwd).trim();
        }

        const output = finalStdout || stderrRaw || (exitCode === 0 ? '' : `Процесс завершился с кодом ${exitCode}`);
        resolve({
          stdout: finalStdout,
          stderr: stderrRaw,
          output,
          newCwd,
          exitCode,
        });
      });
    });
  });
}

function modeToPermissionsString(mode: number, isDirectory: boolean): string {
  const u = (mode >> 6) & 7;
  const g = (mode >> 3) & 7;
  const o = mode & 7;
  const rwx = (perm: number) => {
    return (perm & 4 ? 'r' : '-') + (perm & 2 ? 'w' : '-') + (perm & 1 ? 'x' : '-');
  };
  return (isDirectory ? 'd' : '-') + rwx(u) + rwx(g) + rwx(o);
}

function modeToOctal(mode: number): string {
  const octal = (mode & 0o777).toString(8);
  return '0' + octal;
}

/**
 * List directory on the remote VPS using SFTP
 */
export async function sftpListDirectory(dirPath: string): Promise<{ items: FileItem[]; currentPath: string }> {
  const target = dirPath.startsWith('/') ? dirPath : '/' + dirPath;
  const sftp = await getSftpSession();

  return new Promise((resolve, reject) => {
    sftp.readdir(target, (err, list) => {
      if (err) {
        return reject(new Error(`Не удалось прочитать директорию ${target}: ${err.message}`));
      }

      const items: FileItem[] = list
        .filter((entry) => entry.filename !== '.' && entry.filename !== '..')
        .map((entry) => {
          const isDir = Boolean(entry.attrs.mode && (entry.attrs.mode & 0o40000));
          const cleanPath = target === '/' ? `/${entry.filename}` : `${target}/${entry.filename}`;
          const octal = entry.attrs.mode ? modeToOctal(entry.attrs.mode) : (isDir ? '0755' : '0644');
          const perms = entry.attrs.mode ? modeToPermissionsString(entry.attrs.mode, isDir) : (isDir ? 'drwxr-xr-x' : '-rw-r--r--');

          return {
            name: entry.filename,
            path: cleanPath,
            isDirectory: isDir,
            size: entry.attrs.size || 0,
            modifiedAt: (entry.attrs.mtime || Math.floor(Date.now() / 1000)) * 1000,
            permissions: perms,
            octalPermissions: octal,
            owner: String(entry.attrs.uid ?? 'root'),
            group: String(entry.attrs.gid ?? 'root'),
          };
        })
        .sort((a, b) => {
          if (a.isDirectory && !b.isDirectory) return -1;
          if (!a.isDirectory && b.isDirectory) return 1;
          return a.name.localeCompare(b.name);
        });

      resolve({ items, currentPath: target });
    });
  });
}

/**
 * Read remote file content
 */
export async function sftpReadFile(filePath: string): Promise<{ success: boolean; content?: string; error?: string }> {
  try {
    const sftp = await getSftpSession();
    return new Promise((resolve) => {
      const chunks: Buffer[] = [];
      const stream = sftp.createReadStream(filePath);

      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => {
        const buffer = Buffer.concat(chunks);
        resolve({ success: true, content: buffer.toString('utf8') });
      });
      stream.on('error', (err) => {
        resolve({ success: false, error: err.message });
      });
    });
  } catch (err: any) {
    return { success: false, error: err?.message || 'Ошибка чтения файла через SFTP' };
  }
}

/**
 * Write remote file content
 */
export async function sftpWriteFile(filePath: string, content: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sftp = await getSftpSession();
    return new Promise((resolve) => {
      const stream = sftp.createWriteStream(filePath);
      stream.write(content, 'utf8');
      stream.end();
      stream.on('finish', () => resolve({ success: true }));
      stream.on('error', (err) => resolve({ success: false, error: err.message }));
    });
  } catch (err: any) {
    return { success: false, error: err?.message || 'Ошибка записи файла' };
  }
}

/**
 * Create remote directory
 */
export async function sftpMkdir(dirPath: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sftp = await getSftpSession();
    return new Promise((resolve) => {
      sftp.mkdir(dirPath, (err) => {
        if (err) return resolve({ success: false, error: err.message });
        resolve({ success: true });
      });
    });
  } catch (err: any) {
    return { success: false, error: err?.message || 'Ошибка создания папки' };
  }
}

/**
 * Delete remote file or directory
 */
export async function sftpDelete(targetPath: string): Promise<{ success: boolean; error?: string }> {
  try {
    // For directories or files, run rm -rf via SSH for reliable recursive deletion
    const res = await executeRealSshCommand(`rm -rf ${JSON.stringify(targetPath)}`);
    return { success: res.exitCode === 0, error: res.stderr };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Ошибка удаления' };
  }
}

/**
 * Rename remote file or directory
 */
export async function sftpRename(oldPath: string, newPath: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sftp = await getSftpSession();
    return new Promise((resolve) => {
      sftp.rename(oldPath, newPath, (err) => {
        if (err) return resolve({ success: false, error: err.message });
        resolve({ success: true });
      });
    });
  } catch (err: any) {
    return { success: false, error: err?.message || 'Ошибка переименования' };
  }
}

/**
 * Change permissions on remote file
 */
export async function sftpChmod(targetPath: string, octal: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await executeRealSshCommand(`chmod ${octal} ${JSON.stringify(targetPath)}`);
    return { success: res.exitCode === 0, error: res.stderr };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Ошибка изменения прав' };
  }
}
