const TICKS_AT_UNIX_EPOCH = 621355968000000000;
const TICKS_PER_MILLISECOND = 10000;

export class FormatHelper {
  static formatTrackDuration(totalSeconds: number): string {
    const clamped = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
    const hours = Math.floor(clamped / 3600);
    const minutes = Math.floor((clamped % 3600) / 60);
    const seconds = clamped % 60;
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  static formatTotalDuration(totalMilliseconds: number, compact = false): string {
    const totalSeconds = Math.max(0, Math.floor((Number.isFinite(totalMilliseconds) ? totalMilliseconds : 0) / 1000));
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (compact) {
      if (days > 0) return `${days}d ${hours}h ${minutes}m`;
      if (hours > 0) return `${hours}h ${minutes}m`;
      return `${minutes}m ${seconds}s`;
    }

    const parts: string[] = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0 || days > 0) parts.push(`${hours}h`);
    parts.push(`${minutes}m`);
    parts.push(`${seconds}s`);
    return parts.join(' ');
  }

  static formatFileSize(bytes: number): string {
    const b = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  static formatTrackNumber(trackNumber: number): string {
    if (!Number.isFinite(trackNumber) || trackNumber <= 0) return '';
    return trackNumber < 10 ? `0${Math.floor(trackNumber)}` : `${Math.floor(trackNumber)}`;
  }

  static dateToTicks(date: Date | number): number {
    const ms = typeof date === 'number' ? date : date.getTime();
    return ms * TICKS_PER_MILLISECOND + TICKS_AT_UNIX_EPOCH;
  }

  static ticksToDate(ticks: number): Date {
    const ms = Math.floor((ticks - TICKS_AT_UNIX_EPOCH) / TICKS_PER_MILLISECOND);
    return new Date(ms);
  }
}

export class RatingConverter {
  static starToPopMRating(starRating: number): number {
    switch (starRating) {
      case 0: return 0;
      case 1: return 13;
      case 2: return 1;
      case 3: return 54;
      case 4: return 64;
      case 5: return 118;
      case 6: return 128;
      case 7: return 186;
      case 8: return 196;
      case 9: return 242;
      case 10: return 255;
      default: return 0;
    }
  }

  static popMToStarRating(popMRating: number): number {
    if (popMRating <= 0) return 0;
    if (popMRating === 1) return 2;
    if (popMRating === 64) return 4;
    if (popMRating === 128) return 6;
    if (popMRating === 196) return 8;
    if (popMRating >= 255) return 10;
    if (popMRating < 54) return 1;
    if (popMRating < 64) return 3;
    if (popMRating < 128) return 5;
    if (popMRating < 196) return 7;
    return 9;
  }
}
