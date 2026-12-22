import {
  DirectoryWalkResult,
  FileStat,
  FormatHelper,
  IFileSystem,
} from '@dyad/core';

interface VirtualFileEntry {
  path: string;
  file?: File;
  objectUrl?: string;
  textContent?: string;
  bytes?: Uint8Array;
  size: number;
  mtimeMs: number;
}

function normalizePath(p: string): string {
  const cleaned = (p ?? '').replace(/\\/g, '/').replace(/\/+/g, '/');
  return cleaned.length > 1 ? cleaned.replace(/\/$/, '') : cleaned;
}

/**
 * Browser virtual filesystem backed by File System Access API (`showDirectoryPicker`),
 * `<input type="file" webkitdirectory>` fallback, and an in-memory file/objectURL registry
 * so local music folders and drag-and-drop audio files play cleanly via `WebAudioEngineAdapter`.
 */
export class WebFileSystemAdapter implements IFileSystem {
  readonly pathSeparator = '/';

  private readonly files = new Map<string, VirtualFileEntry>();
  private readonly dirs = new Set<string>(['/', '/dyad', '/dyad/Cache', '/dyad/Cache/CoverArt', '/dyad/Cache/ArtistArt', '/dyad/Themes', '/dyad/CustomTranslations', '/dyad/Playlists', '/dyad/logs', '/music']);

  registerBrowserFile(virtualPath: string, file: File): string {
    const norm = normalizePath(virtualPath.startsWith('/') ? virtualPath : `/music/${virtualPath}`);
    this.ensureParentDirs(norm);
    const prev = this.files.get(norm);
    if (prev?.objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(prev.objectUrl);
    }
    this.files.set(norm, {
      path: norm,
      file,
      size: file.size,
      mtimeMs: file.lastModified || Date.now(),
    });
    return norm;
  }

  getBrowserFile(virtualPath: string): File | undefined {
    return this.files.get(normalizePath(virtualPath))?.file;
  }

  getObjectUrl(virtualPath: string): string {
    const norm = normalizePath(virtualPath);
    const entry = this.files.get(norm);
    if (!entry) return virtualPath;
    if (entry.objectUrl) return entry.objectUrl;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      if (entry.file) {
        entry.objectUrl = URL.createObjectURL(entry.file);
        return entry.objectUrl;
      }
      if (entry.bytes) {
        const copy = new Uint8Array(entry.bytes.byteLength);
        copy.set(entry.bytes);
        const blob = new Blob([copy.buffer], { type: 'image/jpeg' });
        entry.objectUrl = URL.createObjectURL(blob);
        return entry.objectUrl;
      }
    }
    return virtualPath;
  }

  async pickDirectoryInteractiveAsync(): Promise<string> {
    if (typeof window === 'undefined') return '';

    const win = window as unknown as {
      showDirectoryPicker?: () => Promise<any>;
    };

    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const handle = await win.showDirectoryPicker();
        const rootVirtualPath = normalizePath(`/music/${handle.name || 'Library'}`);
        this.ensureDir(rootVirtualPath);
        await this.ingestDirectoryHandleAsync(handle, rootVirtualPath);
        return rootVirtualPath;
      } catch {
        return '';
      }
    }

    return this.pickViaHiddenInputAsync(true);
  }

  async pickFileInteractiveAsync(extensions?: readonly string[]): Promise<string> {
    if (typeof window === 'undefined') return '';
    return this.pickViaHiddenInputAsync(false, extensions);
  }

  private async ingestDirectoryHandleAsync(dirHandle: any, virtualDir: string): Promise<void> {
    for await (const [name, entry] of dirHandle.entries()) {
      const childPath = normalizePath(`${virtualDir}/${name}`);
      if (entry.kind === 'directory') {
        this.ensureDir(childPath);
        await this.ingestDirectoryHandleAsync(entry, childPath);
      } else if (entry.kind === 'file') {
        try {
          const file: File = await entry.getFile();
          this.registerBrowserFile(childPath, file);
        } catch {
          // Skip unreadable files
        }
      }
    }
  }

  private pickViaHiddenInputAsync(directory: boolean, extensions?: readonly string[]): Promise<string> {
    if (typeof document === 'undefined') return Promise.resolve('');
    return new Promise<string>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      if (directory) {
        (input as any).webkitdirectory = true;
        input.multiple = true;
      } else if (extensions && extensions.length > 0) {
        input.accept = extensions.map((e) => (e.startsWith('.') ? e : `.${e}`)).join(',');
      }
      input.style.display = 'none';
      document.body.appendChild(input);

      const cleanup = (): void => {
        if (input.parentNode) input.parentNode.removeChild(input);
      };

      input.addEventListener('change', () => {
        const list = input.files;
        if (!list || list.length === 0) {
          cleanup();
          resolve('');
          return;
        }
        if (directory) {
          let folderRoot = '/music/Selected';
          for (let i = 0; i < list.length; i++) {
            const f = list[i];
            const rel = (f as any).webkitRelativePath || f.name;
            const segments = rel.split('/').filter(Boolean);
            if (i === 0 && segments.length > 1) {
              folderRoot = normalizePath(`/music/${segments[0]}`);
            }
            this.registerBrowserFile(`/music/${rel}`, f);
          }
          this.ensureDir(folderRoot);
          cleanup();
          resolve(folderRoot);
        } else {
          const first = list[0];
          const registered = this.registerBrowserFile(`/music/${first.name}`, first);
          cleanup();
          resolve(registered);
        }
      });

      input.addEventListener('cancel', () => {
        cleanup();
        resolve('');
      });

      input.click();
    });
  }

  combinePath(parts: string[]): string {
    const cleaned = parts.filter((p) => p != null && p.length > 0);
    if (cleaned.length === 0) return '';
    return normalizePath(cleaned.join('/'));
  }

  getDirectoryPath(p: string): string {
    const norm = normalizePath(p);
    const idx = norm.lastIndexOf('/');
    return idx > 0 ? norm.slice(0, idx) : idx === 0 ? '/' : '';
  }

  getFileName(p: string): string {
    const norm = normalizePath(p);
    const idx = norm.lastIndexOf('/');
    return idx >= 0 ? norm.slice(idx + 1) : norm;
  }

  getFileNameWithoutExtension(p: string): string {
    const name = this.getFileName(p);
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(0, dot) : name;
  }

  getFileExtension(p: string): string {
    const name = this.getFileName(p);
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.slice(dot) : '';
  }

  isAbsolutePath(p: string): boolean {
    return (p ?? '').startsWith('/');
  }

  resolvePath(baseDir: string, relativePath: string): string {
    if (this.isAbsolutePath(relativePath)) return normalizePath(relativePath);
    const combined = normalizePath(`${baseDir}/${relativePath}`);
    const parts = combined.split('/');
    const stack: string[] = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') {
        if (stack.length > 0) stack.pop();
      } else {
        stack.push(part);
      }
    }
    return '/' + stack.join('/');
  }

  getRelativePath(fromPath: string, toPath: string): string {
    const a = normalizePath(fromPath).split('/').filter(Boolean);
    const b = normalizePath(toPath).split('/').filter(Boolean);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return [...new Array(a.length - i).fill('..'), ...b.slice(i)].join('/') || '.';
  }

  exists(p: string): boolean {
    const norm = normalizePath(p);
    return this.files.has(norm) || this.dirs.has(norm);
  }

  async existsAsync(p: string): Promise<boolean> {
    return this.exists(p);
  }

  stat(p: string): FileStat {
    const norm = normalizePath(p);
    const f = this.files.get(norm);
    if (f) {
      const ticks = FormatHelper.dateToTicks(f.mtimeMs);
      return { size: f.size, createdTicks: ticks, modifiedTicks: ticks, isFile: true, isDirectory: false };
    }
    if (this.dirs.has(norm)) {
      const ticks = FormatHelper.dateToTicks(Date.now());
      return { size: 0, createdTicks: ticks, modifiedTicks: ticks, isFile: false, isDirectory: true };
    }
    return { size: 0, createdTicks: 0, modifiedTicks: 0, isFile: false, isDirectory: false };
  }

  ensureDir(dirPath: string): void {
    const norm = normalizePath(dirPath);
    if (!norm) return;
    const parts = norm.split('/').filter(Boolean);
    let cur = '';
    for (const part of parts) {
      cur = `${cur}/${part}`;
      this.dirs.add(cur);
    }
  }

  async ensureDirAsync(dirPath: string): Promise<void> {
    this.ensureDir(dirPath);
  }

  getFilesInDirectory(dirPath: string): string[] {
    const norm = normalizePath(dirPath);
    const out: string[] = [];
    for (const key of this.files.keys()) {
      if (this.getDirectoryPath(key) === norm) {
        out.push(key);
      }
    }
    return out;
  }

  async getFilesInDirectoryAsync(dirPath: string): Promise<string[]> {
    return this.getFilesInDirectory(dirPath);
  }

  async getDirectoriesInDirectoryAsync(dirPath: string): Promise<string[]> {
    const norm = normalizePath(dirPath);
    const out: string[] = [];
    for (const dir of this.dirs) {
      if (dir !== norm && this.getDirectoryPath(dir) === norm) {
        out.push(dir);
      }
    }
    return out;
  }

  async walkDirectoryAsync(dirPath: string, extensions?: readonly string[]): Promise<DirectoryWalkResult> {
    const norm = normalizePath(dirPath);
    const prefix = norm === '/' ? '/' : `${norm}/`;
    const extSet =
      extensions && extensions.length > 0
        ? new Set(extensions.map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`)))
        : null;

    const filePaths: string[] = [];
    for (const key of this.files.keys()) {
      if (key.startsWith(prefix)) {
        if (!extSet || extSet.has(this.getFileExtension(key).toLowerCase())) {
          filePaths.push(key);
        }
      }
    }
    return { filePaths, errors: [] };
  }

  readText(filePath: string): string {
    const entry = this.files.get(normalizePath(filePath));
    if (!entry) throw new Error(`File not found: ${filePath}`);
    if (entry.textContent !== undefined) return entry.textContent;
    if (entry.bytes) return new TextDecoder().decode(entry.bytes);
    return '';
  }

  async readLinesAsync(filePath: string): Promise<string[]> {
    const entry = this.files.get(normalizePath(filePath));
    if (!entry) return [];
    const text = entry.textContent ?? (entry.file ? await entry.file.text() : '');
    return text.split(/\r?\n/);
  }

  async readBytesAsync(filePath: string): Promise<Uint8Array> {
    const entry = this.files.get(normalizePath(filePath));
    if (!entry) return new Uint8Array(0);
    if (entry.bytes) return entry.bytes;
    if (entry.file) {
      const buf = await entry.file.arrayBuffer();
      return new Uint8Array(buf);
    }
    if (entry.textContent !== undefined) {
      return new TextEncoder().encode(entry.textContent);
    }
    return new Uint8Array(0);
  }

  writeText(filePath: string, text: string): void {
    const norm = normalizePath(filePath);
    this.ensureParentDirs(norm);
    this.files.set(norm, {
      path: norm,
      textContent: text ?? '',
      size: (text ?? '').length,
      mtimeMs: Date.now(),
    });
  }

  async writeBytesAsync(filePath: string, bytes: Uint8Array): Promise<void> {
    const norm = normalizePath(filePath);
    this.ensureParentDirs(norm);
    const prev = this.files.get(norm);
    if (prev?.objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(prev.objectUrl);
    }
    this.files.set(norm, {
      path: norm,
      bytes: new Uint8Array(bytes),
      size: bytes.byteLength,
      mtimeMs: Date.now(),
    });
  }

  async appendLineAsync(filePath: string, line: string): Promise<void> {
    const existing = this.exists(filePath) ? this.readText(filePath) : '';
    this.writeText(filePath, `${existing}${line}\n`);
  }

  copyFile(src: string, dest: string): void {
    const entry = this.files.get(normalizePath(src));
    if (!entry) throw new Error(`File not found: ${src}`);
    const normDest = normalizePath(dest);
    this.ensureParentDirs(normDest);
    this.files.set(normDest, { ...entry, path: normDest, objectUrl: undefined });
  }

  rename(oldPath: string, newPath: string): void {
    this.copyFile(oldPath, newPath);
    this.files.delete(normalizePath(oldPath));
  }

  async deleteFileIfExistsAsync(filePath: string): Promise<void> {
    const norm = normalizePath(filePath);
    const prev = this.files.get(norm);
    if (prev?.objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(prev.objectUrl);
    }
    this.files.delete(norm);
  }

  deleteDirectoryRecursively(dirPath: string): void {
    const norm = normalizePath(dirPath);
    const prefix = `${norm}/`;
    for (const key of Array.from(this.files.keys())) {
      if (key.startsWith(prefix)) this.files.delete(key);
    }
    for (const dir of Array.from(this.dirs)) {
      if (dir === norm || dir.startsWith(prefix)) this.dirs.delete(dir);
    }
  }

  private ensureParentDirs(filePath: string): void {
    const dir = this.getDirectoryPath(filePath);
    if (dir) this.ensureDir(dir);
  }
}
