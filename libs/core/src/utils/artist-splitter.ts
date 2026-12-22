export class ArtistSplitter {
  /**
   * Parses bracketed setting string like "[feat.][ft.]" into ["feat.", "ft."].
   */
  static parseBracketedList(raw: string): string[] {
    if (!raw) return [];
    const results: string[] = [];
    const regex = /\[([^\]]+)\]/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(raw)) !== null) {
      const value = match[1].trim();
      if (value.length > 0) results.push(value);
    }
    return results;
  }

  static formatBracketedList(items: readonly string[]): string {
    return items
      .map((i) => i.trim())
      .filter((i) => i.length > 0)
      .map((i) => `[${i}]`)
      .join('');
  }

  static splitArtists(
    rawArtists: readonly string[],
    separatorsRaw: string,
    exceptionsRaw: string
  ): string[] {
    const separators = ArtistSplitter.parseBracketedList(separatorsRaw);
    const exceptions = new Set(
      ArtistSplitter.parseBracketedList(exceptionsRaw).map((e) => e.toLowerCase())
    );

    const out: string[] = [];
    const seen = new Set<string>();

    const addUnique = (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        out.push(trimmed);
      }
    };

    for (const raw of rawArtists) {
      const trimmed = raw.trim();
      if (!trimmed) continue;

      if (exceptions.has(trimmed.toLowerCase()) || separators.length === 0) {
        addUnique(trimmed);
        continue;
      }

      const escapedSeps = separators.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const splitRegex = new RegExp(`\\s*(?:${escapedSeps.join('|')})\\s*`, 'gi');
      const parts = trimmed.split(splitRegex);
      for (const part of parts) {
        addUnique(part);
      }
    }

    return out;
  }

  static parsePinnedArtists(rawJson: string): string[] {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      }
    } catch {
      // ignore invalid json
    }
    return [];
  }

  static sortWithPinned<T extends { name: string }>(
    items: readonly T[],
    pinnedNames: readonly string[],
    comparator: (a: T, b: T) => number
  ): T[] {
    const pinnedSet = new Set(pinnedNames.map((p) => p.toLowerCase()));
    return [...items].sort((a, b) => {
      const aPinned = pinnedSet.has(a.name.toLowerCase());
      const bPinned = pinnedSet.has(b.name.toLowerCase());
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;
      return comparator(a, b);
    });
  }
}
