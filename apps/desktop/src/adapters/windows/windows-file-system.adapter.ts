import { DirectoryWalkResult, FileStat, IFileSystem } from '@dyad/core';
import { getDyadNative, NativeFileSystem, toUint8Array } from './native-bridge.types';

interface StatPayload {
  exists: boolean;
  size?: number;
  createdTicks?: number;
  modifiedTicks?: number;
  isFile?: boolean;
  isDirectory?: boolean;
}

export class WindowsFileSystemAdapter implements IFileSystem {
  readonly pathSeparator = '\\';
  private readonly fsOverride?: NativeFileSystem;

  constructor(fs?: NativeFileSystem) {
    this.fsOverride = fs;
  }

  private get fs(): NativeFileSystem {
    const native = this.fsOverride ?? getDyadNative()?.DyadFileSystem;
    if (!native) {
      throw new Error('DyadFileSystem is not available in the current runtime.');
    }
    return native;
  }

  combinePath(parts: string[]): string {
    return this.fs.CombinePath(parts);
  }

  getDirectoryPath(p: string): string {
    return this.fs.GetDirectoryPath(p);
  }

  getFileName(p: string): string {
    return this.fs.GetFileName(p);
  }

  getFileNameWithoutExtension(p: string): string {
    return this.fs.GetFileNameWithoutExtension(p);
  }

  getFileExtension(p: string): string {
    return this.fs.GetFileExtension(p);
  }

  isAbsolutePath(p: string): boolean {
    return this.fs.IsAbsolutePath(p);
  }

  resolvePath(baseDir: string, relativePath: string): string {
    if (!relativePath) {
      return this.fs.ResolvePath(baseDir);
    }
    if (this.fs.IsAbsolutePath(relativePath)) {
      return this.fs.ResolvePath(relativePath);
    }
    return this.fs.ResolvePath(this.fs.CombinePath([baseDir, relativePath]));
  }

  getRelativePath(fromPath: string, toPath: string): string {
    return this.fs.GetRelativePath(fromPath, toPath);
  }

  exists(p: string): boolean {
    return this.fs.Exists(p);
  }

  async existsAsync(p: string): Promise<boolean> {
    return this.fs.ExistsAsync(p);
  }

  stat(p: string): FileStat {
    const raw = this.fs.StatJson(p);
    const parsed = JSON.parse(raw) as StatPayload;
    if (!parsed.exists) {
      return {
        size: 0,
        createdTicks: 0,
        modifiedTicks: 0,
        isFile: false,
        isDirectory: false,
      };
    }
    return {
      size: Number(parsed.size ?? 0),
      createdTicks: Number(parsed.createdTicks ?? 0),
      modifiedTicks: Number(parsed.modifiedTicks ?? 0),
      isFile: Boolean(parsed.isFile),
      isDirectory: Boolean(parsed.isDirectory),
    };
  }

  ensureDir(dirPath: string): void {
    this.fs.EnsureDir(dirPath);
  }

  async ensureDirAsync(dirPath: string): Promise<void> {
    await this.fs.EnsureDirAsync(dirPath);
  }

  getFilesInDirectory(dirPath: string, continueOnError = true, errors?: Error[]): string[] {
    try {
      const files = this.fs.GetFilesInDirectory(dirPath, continueOnError);
      return Array.isArray(files) ? Array.from(files) : [];
    } catch (e) {
      if (continueOnError) {
        errors?.push(e instanceof Error ? e : new Error(String(e)));
        return [];
      }
      throw e;
    }
  }

  async getFilesInDirectoryAsync(
    dirPath: string,
    continueOnError = true,
    errors?: Error[]
  ): Promise<string[]> {
    const raw = await this.fs.GetFilesInDirectoryJsonAsync(dirPath, continueOnError);
    const parsed = JSON.parse(raw) as { files?: string[]; errors?: string[] };
    if (errors && Array.isArray(parsed.errors)) {
      for (const msg of parsed.errors) {
        errors.push(new Error(msg));
      }
    }
    return Array.isArray(parsed.files) ? parsed.files : [];
  }

  async getDirectoriesInDirectoryAsync(
    dirPath: string,
    continueOnError = true,
    errors?: Error[]
  ): Promise<string[]> {
    const raw = await this.fs.GetDirectoriesInDirectoryJsonAsync(dirPath, continueOnError);
    const parsed = JSON.parse(raw) as { directories?: string[]; errors?: string[] };
    if (errors && Array.isArray(parsed.errors)) {
      for (const msg of parsed.errors) {
        errors.push(new Error(msg));
      }
    }
    return Array.isArray(parsed.directories) ? parsed.directories : [];
  }

  async walkDirectoryAsync(dirPath: string, extensions?: readonly string[]): Promise<DirectoryWalkResult> {
    try {
      const extArray = extensions ? Array.from(extensions) : null;
      const raw = await this.fs.WalkDirectoryJsonAsync(dirPath, extArray);
      const parsed = JSON.parse(raw);
      return {
        filePaths: Array.isArray(parsed) ? (parsed as string[]) : [],
        errors: [],
      };
    } catch (e) {
      return {
        filePaths: [],
        errors: [e instanceof Error ? e : new Error(String(e))],
      };
    }
  }

  readText(filePath: string): string {
    return this.fs.ReadText(filePath);
  }

  async readLinesAsync(filePath: string): Promise<string[]> {
    const lines = await this.fs.ReadLinesAsync(filePath);
    return Array.isArray(lines) ? Array.from(lines) : [];
  }

  async readBytesAsync(filePath: string): Promise<Uint8Array> {
    return toUint8Array(await this.fs.ReadBytesAsync(filePath));
  }

  writeText(filePath: string, text: string): void {
    this.fs.WriteText(filePath, text);
  }

  async writeBytesAsync(filePath: string, bytes: Uint8Array): Promise<void> {
    await this.fs.WriteBytesAsync(filePath, bytes);
  }

  async appendLineAsync(filePath: string, line: string): Promise<void> {
    await this.fs.AppendLineAsync(filePath, line);
  }

  copyFile(src: string, dest: string): void {
    this.fs.CopyFile(src, dest, true);
  }

  rename(oldPath: string, newPath: string): void {
    this.fs.MoveFile(oldPath, newPath, true);
  }

  async deleteFileIfExistsAsync(filePath: string): Promise<void> {
    await this.fs.DeleteFileIfExistsAsync(filePath);
  }

  deleteDirectoryRecursively(dirPath: string): void {
    this.fs.DeleteDirectoryRecursively(dirPath);
  }
}
