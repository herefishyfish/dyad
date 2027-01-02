import { File, Folder, knownFolders, path as nsPath } from '@nativescript/core';
import {
  DirectoryWalkResult,
  FileStat,
  FormatHelper,
  IFileSystem,
} from '@dyad/core';

function normalizePath(p: string): string {
  return (p ?? '').replace(/\\/g, '/').replace(/\/+/g, '/');
}

export class MobileFileSystemAdapter implements IFileSystem {
  readonly pathSeparator = '/';

  combinePath(parts: string[]): string {
    const cleaned = parts.filter((part) => part != null && part.length > 0);
    if (cleaned.length === 0) return '';
    return nsPath.join(...cleaned);
  }

  getDirectoryPath(p: string): string {
    const norm = normalizePath(p).replace(/\/$/, '');
    const idx = norm.lastIndexOf('/');
    return idx > 0 ? norm.slice(0, idx) : idx === 0 ? '/' : '';
  }

  getFileName(p: string): string {
    const norm = normalizePath(p).replace(/\/$/, '');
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
    return /^(\/|[a-zA-Z]:[\\/])/.test(p ?? '');
  }

  resolvePath(baseDir: string, relativePath: string): string {
    if (this.isAbsolutePath(relativePath)) {
      return normalizePath(relativePath);
    }
    const combined = normalizePath(`${baseDir}/${relativePath}`);
    const segments = combined.split('/');
    const stack: string[] = [];
    const leadingSlash = combined.startsWith('/');
    for (const seg of segments) {
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (stack.length > 0) stack.pop();
      } else {
        stack.push(seg);
      }
    }
    return (leadingSlash ? '/' : '') + stack.join('/');
  }

  getRelativePath(fromPath: string, toPath: string): string {
    const fromParts = normalizePath(fromPath).split('/').filter(Boolean);
    const toParts = normalizePath(toPath).split('/').filter(Boolean);
    let i = 0;
    while (i < fromParts.length && i < toParts.length && fromParts[i] === toParts[i]) {
      i++;
    }
    const up = new Array(fromParts.length - i).fill('..');
    return [...up, ...toParts.slice(i)].join('/') || '.';
  }

  exists(p: string): boolean {
    if (!p) return false;
    try {
      return File.exists(p) || Folder.exists(p);
    } catch {
      return false;
    }
  }

  async existsAsync(p: string): Promise<boolean> {
    return this.exists(p);
  }

  stat(p: string): FileStat {
    try {
      if (File.exists(p)) {
        const f = File.fromPath(p);
        const modMs = f.lastModified ? f.lastModified.getTime() : Date.now();
        const ticks = FormatHelper.dateToTicks(modMs);
        return {
          size: Number(f.size ?? 0),
          createdTicks: ticks,
          modifiedTicks: ticks,
          isFile: true,
          isDirectory: false,
        };
      }
      if (Folder.exists(p)) {
        const dir = Folder.fromPath(p);
        const modMs = dir.lastModified ? dir.lastModified.getTime() : Date.now();
        const ticks = FormatHelper.dateToTicks(modMs);
        return {
          size: 0,
          createdTicks: ticks,
          modifiedTicks: ticks,
          isFile: false,
          isDirectory: true,
        };
      }
    } catch {
      // Fallback below
    }
    return { size: 0, createdTicks: 0, modifiedTicks: 0, isFile: false, isDirectory: false };
  }

  ensureDir(dirPath: string): void {
    if (!dirPath) return;
    try {
      Folder.fromPath(dirPath);
    } catch {
      // Ignore permission errors on read-only mount points
    }
  }

  async ensureDirAsync(dirPath: string): Promise<void> {
    this.ensureDir(dirPath);
  }

  getFilesInDirectory(dirPath: string, continueOnError = true, errors?: Error[]): string[] {
    if (!dirPath || !Folder.exists(dirPath)) return [];
    const results: string[] = [];
    try {
      const folder = Folder.fromPath(dirPath);
      folder.eachEntity((entity) => {
        if (File.exists(entity.path) && !Folder.exists(entity.path)) {
          results.push(entity.path);
        }
        return true;
      });
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (errors) errors.push(error);
      if (!continueOnError) throw error;
    }
    return results;
  }

  async getFilesInDirectoryAsync(dirPath: string, continueOnError = true, errors?: Error[]): Promise<string[]> {
    return this.getFilesInDirectory(dirPath, continueOnError, errors);
  }

  async getDirectoriesInDirectoryAsync(dirPath: string, continueOnError = true, errors?: Error[]): Promise<string[]> {
    if (!dirPath || !Folder.exists(dirPath)) return [];
    const dirs: string[] = [];
    try {
      const folder = Folder.fromPath(dirPath);
      folder.eachEntity((entity) => {
        if (Folder.exists(entity.path)) {
          dirs.push(entity.path);
        }
        return true;
      });
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (errors) errors.push(error);
      if (!continueOnError) throw error;
    }
    return dirs;
  }

  async walkDirectoryAsync(dirPath: string, extensions?: readonly string[]): Promise<DirectoryWalkResult> {
    const filePaths: string[] = [];
    const errors: Error[] = [];
    const extSet =
      extensions && extensions.length > 0
        ? new Set(extensions.map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`)))
        : null;

    const visit = (currentDir: string): void => {
      if (!currentDir || !Folder.exists(currentDir)) return;
      try {
        const folder = Folder.fromPath(currentDir);
        folder.eachEntity((entity) => {
          try {
            if (Folder.exists(entity.path)) {
              visit(entity.path);
            } else if (File.exists(entity.path)) {
              if (!extSet || extSet.has(this.getFileExtension(entity.path).toLowerCase())) {
                filePaths.push(entity.path);
              }
            }
          } catch (innerErr) {
            errors.push(innerErr instanceof Error ? innerErr : new Error(String(innerErr)));
          }
          return true;
        });
      } catch (err) {
        errors.push(err instanceof Error ? err : new Error(String(err)));
      }
    };

    visit(dirPath);
    return { filePaths, errors };
  }

  readText(filePath: string): string {
    return File.fromPath(filePath).readTextSync();
  }

  async readLinesAsync(filePath: string): Promise<string[]> {
    const text = await File.fromPath(filePath).readText();
    return text.split(/\r?\n/);
  }

  async readBytesAsync(filePath: string): Promise<Uint8Array> {
    const raw: Uint8Array | ArrayLike<number> = File.fromPath(filePath).readSync();
    if (raw instanceof Uint8Array) {
      return raw;
    }
    if (typeof __ANDROID__ !== 'undefined' && __ANDROID__ && raw && typeof raw.length === 'number') {
      const out = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        out[i] = raw[i] & 0xff;
      }
      return out;
    }
    return new Uint8Array(0);
  }

  writeText(filePath: string, text: string): void {
    this.ensureDir(this.getDirectoryPath(filePath));
    File.fromPath(filePath).writeTextSync(text ?? '');
  }

  async writeBytesAsync(filePath: string, bytes: Uint8Array): Promise<void> {
    this.ensureDir(this.getDirectoryPath(filePath));
    const file = File.fromPath(filePath);
    if (typeof __ANDROID__ !== 'undefined' && __ANDROID__) {
      const arr = Array.create('byte', bytes.length);
      for (let i = 0; i < bytes.length; i++) {
        arr[i] = bytes[i] > 127 ? bytes[i] - 256 : bytes[i];
      }
      file.writeSync(arr);
      return;
    }
    if (typeof __IOS__ !== 'undefined' && __IOS__) {
      const nsData = NSData.dataWithBytesLength(bytes as unknown as interop.Pointer, bytes.length);
      file.writeSync(nsData);
      return;
    }
    file.writeSync(bytes);
  }

  async appendLineAsync(filePath: string, line: string): Promise<void> {
    const existing = this.exists(filePath) ? this.readText(filePath) : '';
    this.writeText(filePath, `${existing}${line}\n`);
  }

  copyFile(src: string, dest: string): void {
    this.ensureDir(this.getDirectoryPath(dest));
    const data = File.fromPath(src).readSync();
    File.fromPath(dest).writeSync(data);
  }

  rename(oldPath: string, newPath: string): void {
    this.copyFile(oldPath, newPath);
    if (File.exists(oldPath)) {
      File.fromPath(oldPath).removeSync();
    }
  }

  async deleteFileIfExistsAsync(filePath: string): Promise<void> {
    if (filePath && File.exists(filePath)) {
      await File.fromPath(filePath).remove();
    }
  }

  deleteDirectoryRecursively(dirPath: string): void {
    if (dirPath && Folder.exists(dirPath)) {
      Folder.fromPath(dirPath).removeSync();
    }
  }

  getDefaultAppDataPath(): string {
    return knownFolders.documents().path;
  }
}
