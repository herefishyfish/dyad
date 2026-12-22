export class SearchHelper {
  static removeAccents(value: string): string {
    if (!value) return '';
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[æÆ]/g, 'ae')
      .replace(/[œŒ]/g, 'oe')
      .replace(/ß/g, 'ss')
      .replace(/[øØ]/g, 'o')
      .replace(/[łŁ]/g, 'l')
      .replace(/[đĐ]/g, 'd');
  }

  static normalize(value: string): string {
    return SearchHelper.removeAccents(value ?? '').toLowerCase().trim();
  }

  static matches(haystack: string, query: string): boolean {
    const q = SearchHelper.normalize(query);
    if (!q) return true;
    const h = SearchHelper.normalize(haystack);
    const terms = q.split(/\s+/).filter(Boolean);
    return terms.every((term) => h.includes(term));
  }

  static sanitizeFileName(input: string): string {
    return (input ?? '')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
