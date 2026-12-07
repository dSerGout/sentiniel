import fs from 'fs';
import os from 'os';
import path from 'path';
import { exec } from 'child_process';
import type { FileItem } from '../src/types.ts';
import {
  executeRealSshCommand,
  sftpListDirectory,
  sftpReadFile,
  sftpWriteFile,
  sftpMkdir,
  sftpDelete,
  sftpRename,
  sftpChmod,
} from './realSsh.ts';

/**
 * Checks if the Node process is running directly on the Linux host VPS
 */
export function isRunningOnTargetHost(): boolean {
  try {
    return (
      os.platform() === 'linux' &&
      fs.existsSync('/root') &&
      (fs.existsSync('/root/monitor-dd') || fs.existsSync('/root/cert') || fs.existsSync('/root/.pm2'))
    );
  } catch {
    return false;
  }
}

function modeToPermissionsString(mode: number, isDirectory: boolean, isSymlink: boolean = false): string {
  const u = (mode >> 6) & 7;
  const g = (mode >> 3) & 7;
  const o = mode & 7;
  const rwx = (perm: number) => {
    return (perm & 4 ? 'r' : '-') + (perm & 2 ? 'w' : '-') + (perm & 1 ? 'x' : '-');
  };
  const typeChar = isSymlink ? 'l' : (isDirectory ? 'd' : '-');
  return typeChar + rwx(u) + rwx(g) + rwx(o);
}

function modeToOctal(mode: number): string {
  const octal = (mode & 0o777).toString(8);
  return '0' + octal;
}

/**
 * Parse ls -la output from SSH command as fallback
 */
function parseLsOutput(rawOutput: string, targetPath: string): FileItem[] {
  const lines = rawOutput.split('\n');
  const items: FileItem[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('total ')) continue;

    // Pattern: drwxr-xr-x 14 root root 4096 1789328517 .bashrc
    // or: drwxr-xr-x 14 root root 4096 Sep 13 20:56 filename
    const parts = trimmed.split(/\s+/);
    if (parts.length < 9) continue;

    const perms = parts[0];
    const isDir = perms.startsWith('d');
    const owner = parts[2] || 'root';
    const group = parts[3] || 'root';
    const size = parseInt(parts[4], 10) || 0;
    
    // Check if time is epoch or date string
    let modifiedAt = Date.now();
    let nameStartIndex = 8;

    const epochCandidate = parseInt(parts[5], 10);
    if (!isNaN(epochCandidate) && epochCandidate > 1000000000) {
      modifiedAt = epochCandidate * 1000;
      nameStartIndex = 6;
    }

    const name = parts.slice(nameStartIndex).join(' ');
    if (name === '.' || name === '..' || !name) continue;

    const cleanPath = targetPath === '/' ? `/${name}` : `${targetPath.replace(/\/$/, '')}/${name}`;

    items.push({
      name,
      path: cleanPath,
      isDirectory: isDir,
      size,
      modifiedAt,
      permissions: perms,
      octalPermissions: isDir ? '0755' : '0644',
      owner,
      group,
    });
  }

  return items.sort((a, b) => {
    if (a.isDirectory && !b.isDirectory) return -1;
    if (!a.isDirectory && b.isDirectory) return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Unified command execution
 */
export async function unifiedExecCommand(
  command: string,
  cwd: string = '/root'
): Promise<{ stdout: string; stderr: string; output: string; newCwd: string; exitCode: number }> {
  const safeCwd = cwd && cwd.trim() ? cwd.trim() : '/root';
  const cwdMarker = '__VPS_CWD_MARKER__';

  if (isRunningOnTargetHost()) {
    // Execute directly on the local Linux host with root permissions
    return new Promise((resolve) => {
      const wrappedScript = `cd ${JSON.stringify(safeCwd)} 2>/dev/null || cd /root; ${command}; __EC=$?; echo -n "${cwdMarker}"; pwd; exit $__EC`;

      exec(
        wrappedScript,
        {
          shell: '/bin/bash',
          maxBuffer: 15 * 1024 * 1024,
          timeout: 45000,
        },
        (err, stdoutBuf, stderrBuf) => {
          const stdoutRaw = (stdoutBuf || '').toString();
          const stderrRaw = (stderrBuf || '').toString();
          const exitCode = err ? (err.code ?? 1) : 0;

          let newCwd = safeCwd;
          let finalStdout = stdoutRaw;

          if (stdoutRaw.includes(cwdMarker)) {
            const parts = stdoutRaw.split(cwdMarker);
            finalStdout = parts[0];
            newCwd = (parts[1] || safeCwd).trim();
          }

          const output = finalStdout || stderrRaw || (exitCode === 0 ? '' : `Команда завершилась с кодом ${exitCode}`);

          resolve({
            stdout: finalStdout,
            stderr: stderrRaw,
            output,
            newCwd,
            exitCode: typeof exitCode === 'number' ? exitCode : 1,
          });
        }
      );
    });
  }

  // Running remotely (e.g. in AI Studio sandbox) -> tunnel via SSH
  try {
    return await executeRealSshCommand(command, safeCwd);
  } catch (err: any) {
    return {
      stdout: '',
      stderr: err?.message || 'SSH execution error',
      output: `bash: ошибка связи с SSH демоном: ${err?.message || 'unknown error'}`,
      newCwd: safeCwd,
      exitCode: 1,
    };
  }
}

/**
 * Unified file listing
 */
export async function unifiedListDirectory(
  targetPath: string
): Promise<{ items: FileItem[]; currentPath: string }> {
  let cleanPath = targetPath && targetPath.trim() ? targetPath.trim() : '/';
  if (!cleanPath.startsWith('/')) cleanPath = '/' + cleanPath;
  if (cleanPath.length > 1 && cleanPath.endsWith('/')) {
    cleanPath = cleanPath.slice(0, -1);
  }

  if (isRunningOnTargetHost()) {
    try {
      const dirents = await fs.promises.readdir(cleanPath, { withFileTypes: true });
      const items: FileItem[] = [];

      for (const dirent of dirents) {
        if (dirent.name === '.' || dirent.name === '..') continue;
        const fullPath = cleanPath === '/' ? `/${dirent.name}` : `${cleanPath}/${dirent.name}`;

        try {
          const stats = await fs.promises.lstat(fullPath);
          const isDir = stats.isDirectory();
          const isSymlink = stats.isSymbolicLink();
          const perms = modeToPermissionsString(stats.mode, isDir, isSymlink);
          const octal = modeToOctal(stats.mode);

          items.push({
            name: dirent.name,
            path: fullPath,
            isDirectory: isDir,
            size: stats.size,
            modifiedAt: stats.mtimeMs,
            permissions: perms,
            octalPermissions: octal,
            owner: String(stats.uid),
            group: String(stats.gid),
          });
        } catch {
          // If stat fails on special virtual file or permission
          items.push({
            name: dirent.name,
            path: fullPath,
            isDirectory: dirent.isDirectory(),
            size: 0,
            modifiedAt: Date.now(),
            permissions: dirent.isDirectory() ? 'drwxr-xr-x' : '-rw-r--r--',
            octalPermissions: dirent.isDirectory() ? '0755' : '0644',
            owner: 'root',
            group: 'root',
          });
        }
      }

      items.sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });

      return { items, currentPath: cleanPath };
    } catch (err: any) {
      console.warn('Local fs.readdir failed, trying bash fallback:', err?.message);
      const res = await unifiedExecCommand(`ls -la --time-style=+%s ${JSON.stringify(cleanPath)}`);
      if (res.exitCode === 0) {
        const parsed = parseLsOutput(res.stdout, cleanPath);
        return { items: parsed, currentPath: cleanPath };
      }
      throw err;
    }
  }

  // Running remotely -> SFTP or SSH ls fallback
  try {
    const sftpResult = await sftpListDirectory(cleanPath);
    if (sftpResult && sftpResult.items) {
      return sftpResult;
    }
  } catch (sftpErr: any) {
    console.warn('SFTP list failed, falling back to SSH ls -la:', sftpErr?.message);
  }

  // Fallback to SSH ls command
  const res = await executeRealSshCommand(`ls -la --time-style=+%s ${JSON.stringify(cleanPath)}`);
  if (res.exitCode === 0 && res.stdout) {
    const parsed = parseLsOutput(res.stdout, cleanPath);
    return { items: parsed, currentPath: cleanPath };
  }

  throw new Error(`Не удалось открыть директорию ${cleanPath}: ${res.stderr || res.output || 'ошибка доступа'}`);
}

/**
 * Unified file reading
 */
export async function unifiedReadFile(
  filePath: string
): Promise<{ success: boolean; content?: string; error?: string }> {
  if (isRunningOnTargetHost()) {
    try {
      const content = await fs.promises.readFile(filePath, 'utf8');
      return { success: true, content };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ошибка чтения локального файла' };
    }
  }

  try {
    const res = await sftpReadFile(filePath);
    if (res.success) return res;
  } catch {}

  // Fallback to SSH cat
  const execRes = await executeRealSshCommand(`cat ${JSON.stringify(filePath)}`);
  if (execRes.exitCode === 0) {
    return { success: true, content: execRes.stdout };
  }
  return { success: false, error: execRes.stderr || 'Не удалось прочитать файл' };
}

/**
 * Unified file writing
 */
export async function unifiedWriteFile(
  filePath: string,
  content: string
): Promise<{ success: boolean; error?: string }> {
  if (isRunningOnTargetHost()) {
    try {
      await fs.promises.writeFile(filePath, content ?? '', 'utf8');
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ошибка записи локального файла' };
    }
  }

  try {
    const res = await sftpWriteFile(filePath, content ?? '');
    if (res.success) return res;
  } catch {}

  return { success: false, error: 'Ошибка записи через SFTP' };
}

/**
 * Unified mkdir
 */
export async function unifiedMkdir(
  dirPath: string
): Promise<{ success: boolean; error?: string }> {
  if (isRunningOnTargetHost()) {
    try {
      await fs.promises.mkdir(dirPath, { recursive: true });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ошибка создания директории' };
    }
  }

  return await sftpMkdir(dirPath);
}

/**
 * Unified delete
 */
export async function unifiedDelete(
  targetPath: string
): Promise<{ success: boolean; error?: string }> {
  if (isRunningOnTargetHost()) {
    try {
      await fs.promises.rm(targetPath, { recursive: true, force: true });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ошибка удаления файла/каталога' };
    }
  }

  return await sftpDelete(targetPath);
}

/**
 * Unified rename
 */
export async function unifiedRename(
  oldPath: string,
  newPath: string
): Promise<{ success: boolean; error?: string }> {
  if (isRunningOnTargetHost()) {
    try {
      await fs.promises.rename(oldPath, newPath);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ошибка переименования' };
    }
  }

  return await sftpRename(oldPath, newPath);
}

/**
 * Unified chmod
 */
export async function unifiedChmod(
  targetPath: string,
  octal: string
): Promise<{ success: boolean; error?: string }> {
  if (isRunningOnTargetHost()) {
    try {
      await fs.promises.chmod(targetPath, parseInt(octal, 8));
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ошибка изменения прав chmod' };
    }
  }

  return await sftpChmod(targetPath, octal);
}
