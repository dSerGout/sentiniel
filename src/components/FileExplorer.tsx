import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Folder,
  File,
  FileText,
  FileCode,
  Upload,
  Plus,
  FolderPlus,
  Trash2,
  Edit,
  Download,
  Shield,
  ArrowUp,
  RefreshCw,
  Search,
  Check,
  X,
  AlertCircle,
  Save,
  HardDrive,
} from 'lucide-react';
import type { FileItem } from '../types.ts';
import { formatBytes, formatDateTime } from '../utils/formatters.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch } from '../utils/apiClient.ts';

export const FileExplorer: React.FC = () => {
  const { tr } = useApp();
  const [currentPath, setCurrentPath] = useState<string>('/');
  const [pathInput, setPathInput] = useState<string>('/');
  const [items, setItems] = useState<FileItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showHidden, setShowHidden] = useState<boolean>(true);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [editorFile, setEditorFile] = useState<{ path: string; name: string; content: string } | null>(null);
  const [isSavingFile, setIsSavingFile] = useState<boolean>(false);

  const [newFileDialog, setNewFileDialog] = useState<boolean>(false);
  const [newFileName, setNewFileName] = useState<string>('');

  const [newFolderDialog, setNewFolderDialog] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');

  const [chmodTarget, setChmodTarget] = useState<FileItem | null>(null);
  const [chmodOctal, setChmodOctal] = useState<string>('0644');
  const [chmodOwner, setChmodOwner] = useState<string>('root');
  const [chmodGroup, setChmodGroup] = useState<string>('root');

  const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  const [renameNewName, setRenameNewName] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<FileItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const notify = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadDirectory = useCallback(
    async (path: string) => {
      setIsLoading(true);
      try {
        const res = await apiFetch(`/api/vps/files/list?path=${encodeURIComponent(path)}`);
        const data = await res.json();
        if (res.ok) {
          setItems(data.items || []);
          const resolvedPath = data.currentPath || data.path || path;
          setCurrentPath(resolvedPath);
          setPathInput(resolvedPath);
        } else {
          notify('error', data.error || res.statusText);
        }
      } catch (err: any) {
        notify('error', err?.message || tr('Ошибка чтения директории', 'Directory read failed'));
      } finally {
        setIsLoading(false);
      }
    },
    [tr]
  );

  useEffect(() => {
    loadDirectory('/');
  }, [loadDirectory]);

  const handleNavigate = (path: string) => loadDirectory(path);

  const handleNavigateUp = () => {
    if (currentPath === '/') return;
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    const parent = parts.length === 0 ? '/' : '/' + parts.join('/');
    loadDirectory(parent);
  };

  const handleOpenFile = async (item: FileItem) => {
    if (item.isDirectory) {
      handleNavigate(item.path);
      return;
    }
    try {
      const res = await apiFetch(`/api/vps/files/read?path=${encodeURIComponent(item.path)}`);
      const data = await res.json();
      if (data.success) {
        setEditorFile({ path: item.path, name: item.name, content: data.content ?? '' });
      } else {
        notify('error', data.error || tr('Не удалось прочитать файл', 'Failed to read file'));
      }
    } catch {
      notify('error', tr('Ошибка загрузки файла', 'File read error'));
    }
  };

  const handleSaveEditorContent = async () => {
    if (!editorFile) return;
    setIsSavingFile(true);
    try {
      const res = await apiFetch('/api/vps/files/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: editorFile.path, content: editorFile.content }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', `${editorFile.name} ${tr('сохранён', 'saved')}`);
        loadDirectory(currentPath);
      } else {
        notify('error', data.error || tr('Ошибка сохранения', 'Save failed'));
      }
    } catch {
      notify('error', tr('Ошибка сети', 'Network error'));
    } finally {
      setIsSavingFile(false);
    }
  };

  const handleCreateNewFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    const cleanDir = currentPath === '/' ? '' : currentPath;
    const target = `${cleanDir}/${newFileName.trim()}`;
    try {
      const res = await apiFetch('/api/vps/files/touch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: target }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', `${tr('Создан файл:', 'Created file:')} ${newFileName}`);
        setNewFileDialog(false);
        setNewFileName('');
        loadDirectory(currentPath);
      } else {
        notify('error', data.error || tr('Ошибка создания', 'Create failed'));
      }
    } catch {
      notify('error', tr('Ошибка запроса', 'Request error'));
    }
  };

  const handleCreateNewFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const cleanDir = currentPath === '/' ? '' : currentPath;
    const target = `${cleanDir}/${newFolderName.trim()}`;
    try {
      const res = await apiFetch('/api/vps/files/mkdir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: target }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', `${tr('Создана папка:', 'Created folder:')} ${newFolderName}`);
        setNewFolderDialog(false);
        setNewFolderName('');
        loadDirectory(currentPath);
      } else {
        notify('error', data.error || tr('Ошибка создания папки', 'Create folder failed'));
      }
    } catch {
      notify('error', tr('Ошибка запроса', 'Request error'));
    }
  };

  const handleDelete = async (item: FileItem) => {
    setDeleteTarget(null);
    try {
      const res = await apiFetch(`/api/vps/files/delete?path=${encodeURIComponent(item.path)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        notify('success', `${item.name} ${tr('удалён', 'deleted')}`);
        loadDirectory(currentPath);
      } else {
        notify('error', data.error || tr('Ошибка удаления', 'Delete failed'));
      }
    } catch {
      notify('error', tr('Ошибка запроса', 'Request error'));
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameNewName.trim()) return;
    const parent = currentPath === '/' ? '' : currentPath;
    const newPath = `${parent}/${renameNewName.trim()}`;
    try {
      const res = await apiFetch('/api/vps/files/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPath: renameTarget.path, newPath }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', `${tr('Переименовано:', 'Renamed to:')} ${renameNewName.trim()}`);
        setRenameTarget(null);
        setRenameNewName('');
        loadDirectory(currentPath);
      } else {
        notify('error', data.error || tr('Ошибка переименования', 'Rename failed'));
      }
    } catch {
      notify('error', tr('Ошибка запроса', 'Request error'));
    }
  };

  const handleChmodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chmodTarget) return;
    try {
      const res = await apiFetch('/api/vps/files/chmod', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: chmodTarget.path,
          octal: chmodOctal,
          owner: chmodOwner,
          group: chmodGroup,
        }),
      });
      const data = await res.json();
      if (data.success) {
        notify('success', `${chmodTarget.name}: ${chmodOctal}`);
        setChmodTarget(null);
        loadDirectory(currentPath);
      } else {
        notify('error', data.error || tr('Ошибка смены прав', 'Chmod failed'));
      }
    } catch {
      notify('error', tr('Ошибка запроса', 'Request error'));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const reader = new FileReader();
    reader.onload = async () => {
      const content = reader.result as string;
      try {
        const res = await apiFetch('/api/vps/files/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dirPath: currentPath, fileName: file.name, content }),
        });
        const data = await res.json();
        if (data.success) {
          notify('success', data.message || `${file.name} ${tr('загружен', 'uploaded')}`);
          loadDirectory(currentPath);
        } else {
          notify('error', tr('Ошибка загрузки файла', 'Upload failed'));
        }
      } catch {
        notify('error', tr('Сетевая ошибка при загрузке', 'Upload network error'));
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDownload = async (item: FileItem) => {
    const res = await apiFetch(`/api/vps/files/read?path=${encodeURIComponent(item.path)}`);
    const data = await res.json();
    if (data.success) {
      const blob = new Blob([data.content || ''], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('success', `${item.name} ${tr('скачан', 'downloaded')}`);
    }
  };

  const filteredItems = items
    .filter((it) => (showHidden ? true : !it.name.startsWith('.')))
    .filter((it) => it.name.toLowerCase().includes(searchQuery.toLowerCase()));

  const getFileIcon = (item: FileItem) => {
    if (item.isDirectory) return <Folder className="w-4 h-4 text-amber-500 shrink-0" />;
    const ext = item.name.split('.').pop()?.toLowerCase();
    if (['ts', 'js', 'py', 'sh', 'php', 'json', 'yaml', 'yml'].includes(ext || '')) {
      return <FileCode className="w-4 h-4 text-blue-500 shrink-0" />;
    }
    if (['conf', 'cfg', 'ini', 'env'].includes(ext || '')) {
      return <Shield className="w-4 h-4 text-emerald-500 shrink-0" />;
    }
    if (['log', 'txt', 'md'].includes(ext || '')) {
      return <FileText className="w-4 h-4 text-slate-500 shrink-0" />;
    }
    return <File className="w-4 h-4 text-slate-400 shrink-0" />;
  };

  return (
    <div className="space-y-4">
      {notification && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            notification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{notification.message}</span>
          </div>
          <button onClick={() => setNotification(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Shortcuts */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500 dark:text-slate-400 mr-1">{tr('Переход:', 'Quick paths:')}</span>
          {['/', '/root', '/etc/nginx', '/var/www', '/var/log', '/etc', '/opt'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handleNavigate(p)}
              className={`px-2.5 py-1 rounded-lg font-mono text-[11px] transition-colors cursor-pointer ${
                currentPath === p
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        {/* Path & Actions */}
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pathInput.trim()) loadDirectory(pathInput.trim());
            }}
            className="flex items-center gap-1.5 flex-1 min-w-[260px] max-w-lg"
          >
            <button
              type="button"
              onClick={() => handleNavigate('/')}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              title="/"
            >
              <HardDrive className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
            >
              {tr('Открыть', 'Go')}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNavigateUp}
              disabled={currentPath === '/'}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>{tr('Вверх', 'Up')}</span>
            </button>
            <button
              type="button"
              onClick={() => loadDirectory(currentPath)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title={tr('Обновить', 'Refresh')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setNewFileDialog(true)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{tr('Файл', 'File')}</span>
            </button>
            <button
              type="button"
              onClick={() => setNewFolderDialog(true)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-amber-500" />
              <span>{tr('Папка', 'Folder')}</span>
            </button>
            <label className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{tr('Загрузить', 'Upload')}</span>
              <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        {/* Search bar */}
        <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/30 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr('Поиск в каталоге...', 'Filter files...')}
              className="w-full bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(e) => setShowHidden(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 cursor-pointer"
            />
            <span>{tr('Скрытые файлы (.*)', 'Hidden files (.*)')}</span>
          </label>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium">{tr('Имя', 'Name')}</th>
                <th className="py-2.5 px-4 font-medium w-28">{tr('Размер', 'Size')}</th>
                <th className="py-2.5 px-4 font-medium w-28">{tr('Права', 'Mode')}</th>
                <th className="py-2.5 px-4 font-medium w-32">{tr('Владелец', 'Owner')}</th>
                <th className="py-2.5 px-4 font-medium w-40">{tr('Изменён', 'Modified')}</th>
                <th className="py-2.5 px-4 font-medium w-36 text-right">{tr('Действия', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    {tr('Чтение файловой системы...', 'Reading directory...')}
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    {tr('Директория пуста', 'Directory is empty')}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr
                    key={item.path}
                    onClick={() => handleOpenFile(item)}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors cursor-pointer group"
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5 font-medium">
                        {getFileIcon(item)}
                        <span
                          className={
                            item.isDirectory
                              ? 'text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400'
                              : 'text-slate-700 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400'
                          }
                        >
                          {item.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.isDirectory ? '—' : formatBytes(item.size)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {item.permissions}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                      {item.owner}:{item.group}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatDateTime(item.modifiedAt)}
                    </td>
                    <td className="py-2.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {!item.isDirectory && (
                          <button
                            type="button"
                            onClick={() => handleOpenFile(item)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 cursor-pointer"
                            title={tr('Редактировать', 'Edit')}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setChmodTarget(item);
                            setChmodOctal(item.octalPermissions);
                            setChmodOwner(item.owner);
                            setChmodGroup(item.group);
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-amber-600 cursor-pointer"
                          title="CHMOD"
                        >
                          <Shield className="w-3.5 h-3.5" />
                        </button>
                        {!item.isDirectory && (
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-emerald-600 cursor-pointer"
                            title={tr('Скачать', 'Download')}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(item);
                            setRenameNewName(item.name);
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-indigo-600 cursor-pointer"
                          title={tr('Переименовать', 'Rename')}
                        >
                          <Edit className="w-3.5 h-3.5 rotate-45" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 text-slate-500 hover:text-rose-600 cursor-pointer"
                          title={tr('Удалить', 'Delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr('Удалить объект?', 'Delete item?')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr('Вы уверены, что хотите удалить', 'Are you sure you want to delete')}{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{deleteTarget.name}</span>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {tr('Отмена', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteTarget)}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {tr('Удалить', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Code Editor Modal */}
      {editorFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-4xl h-[85vh] bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs">
                <FileCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="font-semibold text-slate-900 dark:text-white">{editorFile.name}</span>
                <span className="text-slate-400 font-mono">({editorFile.path})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveEditorContent}
                  disabled={isSavingFile}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingFile ? tr('Сохранение...', 'Saving...') : tr('Сохранить (Ctrl+S)', 'Save (Ctrl+S)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorFile(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-50 dark:bg-[#0B0F17] p-4 overflow-hidden">
              <textarea
                value={editorFile.content}
                onChange={(e) => setEditorFile({ ...editorFile, content: e.target.value })}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                    e.preventDefault();
                    handleSaveEditorContent();
                  }
                }}
                className="w-full h-full bg-transparent text-slate-900 dark:text-slate-100 text-xs font-mono resize-none focus:outline-none leading-relaxed"
                spellCheck={false}
              />
            </div>
          </div>
        </div>
      )}

      {/* New File / Folder / Rename / Chmod Modals */}
      {newFileDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              {tr('Новый файл', 'New File')}
            </h3>
            <form onSubmit={handleCreateNewFile} className="space-y-4">
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="config.json"
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                autoFocus
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewFileDialog(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                  {tr('Создать', 'Create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {newFolderDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              {tr('Новая папка', 'New Folder')}
            </h3>
            <form onSubmit={handleCreateNewFolder} className="space-y-4">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="logs"
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                autoFocus
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewFolderDialog(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                  {tr('Создать', 'Create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              {tr('Переименовать', 'Rename')}
            </h3>
            <form onSubmit={handleRenameSubmit} className="space-y-4">
              <input
                type="text"
                value={renameNewName}
                onChange={(e) => setRenameNewName(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                autoFocus
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                  {tr('Сохранить', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {chmodTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              {tr('Права доступа (CHMOD)', 'Permissions (CHMOD)')}
            </h3>
            <p className="text-xs font-mono text-slate-500 mb-4">{chmodTarget.path}</p>
            <form onSubmit={handleChmodSubmit} className="space-y-4">
              <input
                type="text"
                value={chmodOctal}
                onChange={(e) => setChmodOctal(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              <div className="flex gap-2">
                {['0755', '0644', '0600'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChmodOctal(m)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setChmodTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {tr('Отмена', 'Cancel')}
                </button>
                <button type="submit" className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                  {tr('Применить', 'Apply')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
