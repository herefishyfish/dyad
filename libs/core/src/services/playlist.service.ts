import { Inject, Injectable, Optional } from '@angular/core';
import {
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  ILogger,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { TrackRepository } from '../data/repositories';
import { DYAD_CONSTANTS, FILE_FORMATS } from '../models/constants';
import {
  Playlist,
  PlaylistFolder,
  SmartPlaylistDefinition,
  SmartPlaylistRule,
  Track,
} from '../models/domain.models';
import { SearchHelper } from '../utils/search-helper';

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function encodeXmlEntities(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Pure TypeScript `.dspl` XML parser & serializer (zero external XML dependencies).
 */
export class SmartPlaylistParser {
  static parseXml(xmlContent: string): SmartPlaylistDefinition {
    const nameMatch = xmlContent.match(/<name>([\s\S]*?)<\/name>/i);
    const matchModeMatch = xmlContent.match(/<match>([\s\S]*?)<\/match>/i);
    const limitMatch = xmlContent.match(/<limit(?:\s+type="([^"]*)")?\s*>([\s\S]*?)<\/limit>/i);

    const name = decodeXmlEntities((nameMatch?.[1] ?? '').trim());
    const match: 'all' | 'any' = (matchModeMatch?.[1] ?? 'all').trim().toLowerCase() === 'any' ? 'any' : 'all';

    let limitType: string | undefined;
    let limitValue: number | undefined;
    if (limitMatch) {
      limitType = limitMatch[1] || 'songs';
      const parsedVal = Number(limitMatch[2].trim());
      if (Number.isFinite(parsedVal) && parsedVal > 0) {
        limitValue = parsedVal;
      }
    }

    const rules: SmartPlaylistRule[] = [];
    const ruleRegex = /<rule\s+([^>]+)>([\s\S]*?)<\/rule>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = ruleRegex.exec(xmlContent)) !== null) {
      const attrs = rm[1];
      const fieldMatch = attrs.match(/field="([^"]*)"/i);
      const operatorMatch = attrs.match(/operator="([^"]*)"/i);
      const field = (fieldMatch?.[1] ?? '').trim();
      const operator = (operatorMatch?.[1] ?? '').trim();
      const value = decodeXmlEntities(rm[2].trim());
      if (field && operator) {
        rules.push({ field, operator, value });
      }
    }

    return { name, match, limitType, limitValue, rules };
  }

  static serializeXml(definition: SmartPlaylistDefinition): string {
    const lines: string[] = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<smartplaylist>',
      `  <name>${encodeXmlEntities(definition.name)}</name>`,
      `  <match>${definition.match === 'any' ? 'any' : 'all'}</match>`,
    ];
    if (definition.limitValue != null && definition.limitValue > 0) {
      const type = encodeXmlEntities(definition.limitType || 'songs');
      lines.push(`  <limit type="${type}">${Math.floor(definition.limitValue)}</limit>`);
    }
    for (const rule of definition.rules) {
      lines.push(
        `  <rule field="${encodeXmlEntities(rule.field)}" operator="${encodeXmlEntities(rule.operator)}">${encodeXmlEntities(rule.value)}</rule>`
      );
    }
    lines.push('</smartplaylist>');
    return lines.join('\n');
  }
}

/**
 * Exact upstream accent-insensitive SQLite WHERE clause builder for `.dspl` smart playlists.
 */
export class SmartPlaylistQueryBuilder {
  private static readonly FIELD_TO_COLUMN: Record<string, string> = {
    artist: 't.Artists',
    albumartist: 't.AlbumArtists',
    genre: 't.Genres',
    title: 't.TrackTitle',
    albumtitle: 't.AlbumTitle',
    bitrate: 't.BitRate',
    tracknumber: 't.TrackNumber',
    trackcount: 't.TrackCount',
    discnumber: 't.DiscNumber',
    disccount: 't.DiscCount',
    year: 't.Year',
    bpm: 't.BeatsPerMinute',
    rating: 't.NewRating',
    love: 't.Love',
    playcount: 't.PlayCount',
    skipcount: 't.SkipCount',
  };

  private static readonly DELIMITED_FIELDS = new Set(['artist', 'albumartist', 'genre']);
  private static readonly TEXT_FIELDS = new Set(['artist', 'albumartist', 'genre', 'title', 'albumtitle']);
  private static readonly NUMERIC_FIELDS = new Set([
    'bitrate', 'tracknumber', 'trackcount', 'discnumber', 'disccount',
    'year', 'bpm', 'rating', 'love', 'playcount', 'skipcount',
  ]);

  private static readonly LOWER_ACCENTS: ReadonlyArray<[string, string]> = [
    ['à', 'a'], ['á', 'a'], ['â', 'a'], ['ã', 'a'], ['ä', 'a'], ['å', 'a'],
    ['ç', 'c'],
    ['è', 'e'], ['é', 'e'], ['ê', 'e'], ['ë', 'e'],
    ['ì', 'i'], ['í', 'i'], ['î', 'i'], ['ï', 'i'],
    ['ñ', 'n'],
    ['ò', 'o'], ['ó', 'o'], ['ô', 'o'], ['õ', 'o'], ['ö', 'o'],
    ['ù', 'u'], ['ú', 'u'], ['û', 'u'], ['ü', 'u'],
    ['ý', 'y'], ['ÿ', 'y'],
  ];

  private static readonly ALL_ACCENTS: ReadonlyArray<[string, string]> = [
    ...SmartPlaylistQueryBuilder.LOWER_ACCENTS,
    ...SmartPlaylistQueryBuilder.LOWER_ACCENTS.map(([a, p]): [string, string] => [a.toUpperCase(), p]),
  ];

  static buildWhereClause(definition: SmartPlaylistDefinition): string {
    if (!definition.rules || definition.rules.length === 0) return '';
    const clauses = definition.rules
      .map((rule) => SmartPlaylistQueryBuilder.buildRuleClause(rule))
      .filter((c) => c.length > 0);
    if (clauses.length === 0) return '';

    const joiner = definition.match === 'any' ? ' OR ' : ' AND ';
    let whereClause = `(${clauses.join(joiner)})`;
    if (definition.limitType === 'songs' && definition.limitValue != null && definition.limitValue > 0) {
      whereClause += ` LIMIT ${Math.floor(definition.limitValue)}`;
    }
    return whereClause;
  }

  private static buildRuleClause(rule: SmartPlaylistRule): string {
    const col = SmartPlaylistQueryBuilder.FIELD_TO_COLUMN[rule.field];
    if (!col) return '';

    const isDelimited = SmartPlaylistQueryBuilder.DELIMITED_FIELDS.has(rule.field);
    const isText = SmartPlaylistQueryBuilder.TEXT_FIELDS.has(rule.field);
    const isNumeric = SmartPlaylistQueryBuilder.NUMERIC_FIELDS.has(rule.field);
    const escaped = SmartPlaylistQueryBuilder.escapeValue(rule.value, isText);
    const numVal = Number.isNaN(parseInt(rule.value, 10)) ? 0 : parseInt(rule.value, 10);
    const delim = DYAD_CONSTANTS.columnValueDelimiter;

    switch (rule.operator) {
      case 'is':
        if (isDelimited) {
          return `${SmartPlaylistQueryBuilder.accentInsensitive(col)} LIKE '%${delim}${escaped}${delim}%'`;
        }
        if (isText) return `${SmartPlaylistQueryBuilder.accentInsensitive(col)} = '${escaped}'`;
        if (isNumeric) return `${col} = ${numVal}`;
        return `${col} = '${escaped}'`;
      case 'isnot':
        if (isDelimited) {
          return `NOT ${SmartPlaylistQueryBuilder.accentInsensitive(col)} LIKE '%${delim}${escaped}${delim}%'`;
        }
        if (isText) return `${SmartPlaylistQueryBuilder.accentInsensitive(col)} != '${escaped}'`;
        if (isNumeric) return `${col} != ${numVal}`;
        return `${col} != '${escaped}'`;
      case 'contains':
        if (isText) return `${SmartPlaylistQueryBuilder.accentInsensitive(col)} LIKE '%${escaped}%'`;
        return `LOWER(${col}) LIKE LOWER('%${escaped}%')`;
      case 'doesnotcontain':
        if (isText) return `${SmartPlaylistQueryBuilder.accentInsensitive(col)} NOT LIKE '%${escaped}%'`;
        return `LOWER(${col}) NOT LIKE LOWER('%${escaped}%')`;
      case 'greaterthan':
        return `${col} > ${numVal}`;
      case 'lessthan':
        return `${col} < ${numVal}`;
      default:
        return '';
    }
  }

  private static escapeValue(val: string, isText: boolean): string {
    const normalized = isText ? SearchHelper.removeAccents(val).toLowerCase() : val;
    return normalized.replace(/'/g, "''");
  }

  private static accentInsensitive(col: string): string {
    let expr = `LOWER(${col})`;
    for (const [accented, plain] of SmartPlaylistQueryBuilder.ALL_ACCENTS) {
      expr = `REPLACE(${expr}, '${accented}', '${plain}')`;
    }
    return expr;
  }
}

@Injectable({ providedIn: 'root' })
export class PlaylistService {
  private readonly logger: ILogger;

  constructor(
    @Inject(DYAD_FILE_SYSTEM) private readonly fs: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() private readonly trackRepository?: TrackRepository,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger
  ) {
    this.logger = logger ?? new MemoryLogger();
  }

  getPlaylistsParentFolderPath(): string {
    const musicDir = this.system?.getMusicDirectory() ?? '';
    if (musicDir && this.fs.exists(musicDir)) {
      return this.fs.combinePath([musicDir, 'Dyad', 'Playlists']);
    }
    const appData = this.system?.getApplicationDataDirectory() ?? '';
    return this.fs.combinePath([appData, 'Playlists']);
  }

  async getPlaylistFoldersAsync(): Promise<PlaylistFolder[]> {
    const root = this.getPlaylistsParentFolderPath();
    this.fs.ensureDir(root);
    const subDirs = await this.fs.getDirectoriesInDirectoryAsync(root);
    const folders: PlaylistFolder[] = [
      { name: 'Unsorted', path: root, isModifiable: false, isDefault: true },
    ];
    for (const dir of subDirs) {
      folders.push({
        name: this.fs.getFileName(dir),
        path: dir,
        isModifiable: true,
        isDefault: false,
      });
    }
    return folders;
  }

  async getPlaylistsInFolderAsync(folder: PlaylistFolder): Promise<Playlist[]> {
    if (!this.fs.exists(folder.path)) return [];
    const files = (await this.fs.getFilesInDirectoryAsync(folder.path)).sort();
    const playlists: Playlist[] = [];

    for (const file of files) {
      const ext = this.fs.getFileExtension(file).toLowerCase();
      if (!FILE_FORMATS.playlistExtensions.includes(ext)) continue;

      const stem = this.fs.getFileNameWithoutExtension(file);
      let imagePath = '';
      for (const imgExt of FILE_FORMATS.playlistImageExtensions) {
        const candidate = this.fs.combinePath([folder.path, `${stem}${imgExt}`]);
        if (this.fs.exists(candidate)) {
          imagePath = candidate;
          break;
        }
      }

      playlists.push({
        name: stem,
        folderName: folder.name,
        path: file,
        imagePath,
        isSmartPlaylist: ext === FILE_FORMATS.dspl,
        isDefault: false,
      });
    }
    return playlists;
  }

  async decodeM3uTrackPathsAsync(playlistPath: string): Promise<string[]> {
    const lines = await this.fs.readLinesAsync(playlistPath);
    const dir = this.fs.getDirectoryPath(playlistPath);
    const paths: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      paths.push(this.fs.isAbsolutePath(trimmed) ? trimmed : this.fs.resolvePath(dir, trimmed));
    }
    return paths;
  }

  async writeM3uPlaylistAsync(playlistPath: string, trackPaths: readonly string[]): Promise<void> {
    const content = ['#EXTM3U', ...trackPaths].join('\n') + '\n';
    this.fs.writeText(playlistPath, content);
  }

  async createStaticPlaylistAsync(folderPath: string, name: string, trackPaths: readonly string[] = []): Promise<Playlist> {
    const safeName = SearchHelper.sanitizeFileName(name);
    const filePath = this.fs.combinePath([folderPath, `${safeName}${FILE_FORMATS.m3u8}`]);
    await this.writeM3uPlaylistAsync(filePath, trackPaths);
    return {
      name: safeName,
      folderName: this.fs.getFileName(folderPath),
      path: filePath,
      imagePath: '',
      isSmartPlaylist: false,
      isDefault: false,
    };
  }

  async createOrUpdateSmartPlaylistAsync(folderPath: string, definition: SmartPlaylistDefinition): Promise<Playlist> {
    const safeName = SearchHelper.sanitizeFileName(definition.name);
    const filePath = this.fs.combinePath([folderPath, `${safeName}${FILE_FORMATS.dspl}`]);
    this.fs.writeText(filePath, SmartPlaylistParser.serializeXml(definition));
    return {
      name: safeName,
      folderName: this.fs.getFileName(folderPath),
      path: filePath,
      imagePath: '',
      isSmartPlaylist: true,
      isDefault: false,
    };
  }

  async getTracksForPlaylistAsync(playlist: Playlist): Promise<Track[]> {
    if (!this.trackRepository) return [];
    if (playlist.isSmartPlaylist) {
      const xml = this.fs.readText(playlist.path);
      const def = SmartPlaylistParser.parseXml(xml);
      const whereClause = SmartPlaylistQueryBuilder.buildWhereClause(def);
      return this.trackRepository.getTracksWithWhereClause(whereClause);
    }
    const paths = await this.decodeM3uTrackPathsAsync(playlist.path);
    const found = this.trackRepository.getTracksByPaths(paths);
    const bySafePath = new Map(found.map((t) => [t.safePath, t]));
    return paths.map((p) => bySafePath.get(p.toLowerCase())).filter((t): t is Track => t !== undefined);
  }

  async deletePlaylistAsync(playlist: Playlist): Promise<void> {
    await this.fs.deleteFileIfExistsAsync(playlist.path);
    if (playlist.imagePath) {
      await this.fs.deleteFileIfExistsAsync(playlist.imagePath);
    }
  }
}
