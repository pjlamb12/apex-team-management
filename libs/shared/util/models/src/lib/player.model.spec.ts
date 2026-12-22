import {
  parsePreferredPositions,
  formatPreferredPositions,
  hasPreferredPosition,
  formatPlayerFullName,
} from './player.model';

describe('player.model helpers', () => {
  describe('parsePreferredPositions', () => {
    it('returns an empty array for empty, null, or undefined input', () => {
      expect(parsePreferredPositions(undefined)).toEqual([]);
      expect(parsePreferredPositions(null)).toEqual([]);
      expect(parsePreferredPositions('')).toEqual([]);
      expect(parsePreferredPositions('   ')).toEqual([]);
    });

    it('parses single and comma-separated positions with trimming and deduplication', () => {
      expect(parsePreferredPositions('Goalkeeper')).toEqual(['Goalkeeper']);
      expect(parsePreferredPositions('Midfielder, Forward')).toEqual(['Midfielder', 'Forward']);
      expect(parsePreferredPositions(' Midfielder , , Forward , Midfielder ')).toEqual([
        'Midfielder',
        'Forward',
      ]);
    });
  });

  describe('formatPreferredPositions', () => {
    it('returns an empty string for empty, null, or undefined input', () => {
      expect(formatPreferredPositions(undefined)).toEqual('');
      expect(formatPreferredPositions(null)).toEqual('');
      expect(formatPreferredPositions([])).toEqual('');
    });

    it('formats, trims, and deduplicates positions with comma-space separator', () => {
      expect(formatPreferredPositions(['Midfielder', 'Forward'])).toEqual('Midfielder, Forward');
      expect(formatPreferredPositions(['  Defender ', '', 'Midfielder', 'Defender'])).toEqual(
        'Defender, Midfielder'
      );
    });
  });

  describe('hasPreferredPosition', () => {
    it('matches exact positions case-insensitively within single or multi-position strings', () => {
      expect(hasPreferredPosition('Goalkeeper', 'Goalkeeper')).toBe(true);
      expect(hasPreferredPosition('Defender, Goalkeeper', 'goalkeeper')).toBe(true);
      expect(hasPreferredPosition('Midfielder, Forward', 'Goalkeeper')).toBe(false);
      expect(hasPreferredPosition('', 'Goalkeeper')).toBe(false);
      expect(hasPreferredPosition(undefined, 'Goalkeeper')).toBe(false);
    });
  });

  describe('formatPlayerFullName', () => {
    it('joins first and last name when both exist', () => {
      expect(formatPlayerFullName({ firstName: 'Alex', lastName: 'Morgan' })).toBe('Alex Morgan');
    });

    it('returns only first name without trailing space when last name is missing or blank', () => {
      expect(formatPlayerFullName({ firstName: 'Alex', lastName: '' })).toBe('Alex');
      expect(formatPlayerFullName({ firstName: 'Alex', lastName: '   ' })).toBe('Alex');
      expect(formatPlayerFullName({ firstName: 'Alex', lastName: null })).toBe('Alex');
      expect(formatPlayerFullName({ firstName: 'Alex' })).toBe('Alex');
    });

    it('returns empty string for nullish player', () => {
      expect(formatPlayerFullName(null)).toBe('');
      expect(formatPlayerFullName(undefined)).toBe('');
    });
  });
});
