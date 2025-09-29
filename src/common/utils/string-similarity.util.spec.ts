import {
  calculateLevenshteinDistance,
  findMostSimilarString,
  getSuggestions,
  getFieldSuggestion,
  COMMON_FIELD_MAPPINGS,
} from './string-similarity.util';

describe('String Similarity Utilities', () => {
  describe('calculateLevenshteinDistance', () => {
    it('should return 0 for identical strings', () => {
      expect(calculateLevenshteinDistance('hello', 'hello')).toBe(0);
      expect(calculateLevenshteinDistance('', '')).toBe(0);
    });

    it('should calculate distance for simple substitutions', () => {
      expect(calculateLevenshteinDistance('cat', 'bat')).toBe(1);
      expect(calculateLevenshteinDistance('hello', 'hallo')).toBe(1);
    });

    it('should calculate distance for insertions', () => {
      expect(calculateLevenshteinDistance('cat', 'cats')).toBe(1);
      expect(calculateLevenshteinDistance('hello', 'helllo')).toBe(1);
    });

    it('should calculate distance for deletions', () => {
      expect(calculateLevenshteinDistance('cats', 'cat')).toBe(1);
      expect(calculateLevenshteinDistance('hello', 'helo')).toBe(1);
    });

    it('should calculate distance for complex differences', () => {
      expect(calculateLevenshteinDistance('fullName', 'name')).toBe(5); // full -> '' = 4 deletions, N -> n = 1 substitution
      expect(calculateLevenshteinDistance('tasks', 'items')).toBe(4); // t->i, a->t, s->e, k->m = 4 substitutions
      expect(
        calculateLevenshteinDistance('dependencies', 'dependencyIds'),
      ).toBe(3); // Insert I, d, s
    });

    it('should handle empty strings', () => {
      expect(calculateLevenshteinDistance('hello', '')).toBe(5);
      expect(calculateLevenshteinDistance('', 'world')).toBe(5);
    });

    it('should be case sensitive', () => {
      expect(calculateLevenshteinDistance('Hello', 'hello')).toBe(1);
      expect(calculateLevenshteinDistance('NAME', 'name')).toBe(4);
    });
  });

  describe('findMostSimilarString', () => {
    const validFields = ['name', 'email', 'firstName', 'lastName', 'password'];

    it('should find exact matches', () => {
      expect(findMostSimilarString('name', validFields)).toBe('name');
      expect(findMostSimilarString('email', validFields)).toBe('email');
    });

    it('should find close matches within threshold', () => {
      expect(findMostSimilarString('nam', validFields)).toBe('name');
      expect(findMostSimilarString('firstname', validFields)).toBe('firstName');
      expect(findMostSimilarString('lastname', validFields)).toBe('lastName');
    });

    it('should be case insensitive when finding matches', () => {
      expect(findMostSimilarString('NAME', validFields)).toBe('name');
      expect(findMostSimilarString('FirstName', validFields)).toBe('firstName');
      expect(findMostSimilarString('LASTNAME', validFields)).toBe('lastName');
    });

    it('should return undefined for strings beyond threshold', () => {
      expect(findMostSimilarString('fullName', validFields, 3)).toBeUndefined();
      expect(findMostSimilarString('username', validFields, 3)).toBeUndefined();
    });

    it('should respect custom maxDistance', () => {
      expect(findMostSimilarString('nam', validFields, 1)).toBe('name');
      expect(findMostSimilarString('na', validFields, 1)).toBeUndefined();
      expect(findMostSimilarString('na', validFields, 2)).toBe('name');
    });

    it('should find the closest match when multiple options exist', () => {
      const fields = ['item', 'items', 'itemsList'];
      expect(findMostSimilarString('item', fields)).toBe('item'); // Exact match
      expect(findMostSimilarString('itms', fields)).toBe('items'); // Closest
    });
  });

  describe('getSuggestions', () => {
    const validFields = ['name', 'email', 'items', 'dependencyIds'];

    it('should return suggestions for multiple incorrect fields', () => {
      const incorrectFields = ['fullName', 'emailAddress', 'tasks'];
      const suggestions = getSuggestions(incorrectFields, validFields);

      expect(suggestions.get('fullName')).toBeUndefined(); // Too different
      expect(suggestions.get('emailAddress')).toBeUndefined(); // Too different
      expect(suggestions.get('tasks')).toBeUndefined(); // Too different (distance = 4)
    });

    it('should return map with undefined for no matches', () => {
      const incorrectFields = ['xyz', 'veryDifferent'];
      const suggestions = getSuggestions(incorrectFields, validFields);

      expect(suggestions.get('xyz')).toBeUndefined();
      expect(suggestions.get('veryDifferent')).toBeUndefined(); // 'abc' was too close to 'name' (distance = 3)
    });

    it('should find close matches', () => {
      const incorrectFields = ['nam', 'emal', 'item'];
      const suggestions = getSuggestions(incorrectFields, validFields);

      expect(suggestions.get('nam')).toBe('name');
      expect(suggestions.get('emal')).toBe('email');
      expect(suggestions.get('item')).toBe('items');
    });
  });

  describe('getFieldSuggestion', () => {
    const validFields = [
      'name',
      'email',
      'items',
      'dependencyIds',
      'recurrenceType',
      'startsAt',
    ];

    it('should use common mappings first', () => {
      expect(getFieldSuggestion('fullName', validFields)).toBe('name');
      expect(getFieldSuggestion('tasks', validFields)).toBe('items');
      expect(getFieldSuggestion('dependencies', validFields)).toBe(
        'dependencyIds',
      );
      expect(getFieldSuggestion('frequency', validFields)).toBe(
        'recurrenceType',
      );
      expect(getFieldSuggestion('startDate', validFields)).toBe('startsAt');
    });

    it('should fall back to Levenshtein distance for unknown mappings', () => {
      expect(getFieldSuggestion('nam', validFields)).toBe('name');
      expect(getFieldSuggestion('emal', validFields)).toBe('email');
      expect(getFieldSuggestion('item', validFields)).toBe('items');
    });

    it('should return undefined for very different strings', () => {
      expect(getFieldSuggestion('xyz', validFields)).toBeUndefined();
      expect(
        getFieldSuggestion('completely_different', validFields),
      ).toBeUndefined();
    });

    it('should not suggest common mapping if not in valid fields', () => {
      const limitedFields = ['email', 'password'];
      expect(getFieldSuggestion('fullName', limitedFields)).toBeUndefined();
      expect(getFieldSuggestion('tasks', limitedFields)).toBeUndefined();
    });

    it('should handle case variations in common mappings', () => {
      expect(getFieldSuggestion('full_name', validFields)).toBe('name');
      expect(getFieldSuggestion('start_date', validFields)).toBe('startsAt');
    });
  });

  describe('COMMON_FIELD_MAPPINGS', () => {
    it('should contain expected name field mappings', () => {
      expect(COMMON_FIELD_MAPPINGS.fullName).toBe('name');
      expect(COMMON_FIELD_MAPPINGS.full_name).toBe('name');
      expect(COMMON_FIELD_MAPPINGS.displayName).toBe('name');
      expect(COMMON_FIELD_MAPPINGS.display_name).toBe('name');
    });

    it('should contain expected batch operation mappings', () => {
      expect(COMMON_FIELD_MAPPINGS.tasks).toBe('items');
      expect(COMMON_FIELD_MAPPINGS.data).toBe('items');
      expect(COMMON_FIELD_MAPPINGS.records).toBe('items');
      expect(COMMON_FIELD_MAPPINGS.entries).toBe('items');
    });

    it('should contain expected date field mappings', () => {
      expect(COMMON_FIELD_MAPPINGS.startDate).toBe('startsAt');
      expect(COMMON_FIELD_MAPPINGS.start_date).toBe('startsAt');
      expect(COMMON_FIELD_MAPPINGS.endDate).toBe('endsAt');
      expect(COMMON_FIELD_MAPPINGS.end_date).toBe('endsAt');
    });

    it('should contain expected recurrence field mappings', () => {
      expect(COMMON_FIELD_MAPPINGS.frequency).toBe('recurrenceType');
      expect(COMMON_FIELD_MAPPINGS.recurrence).toBe('recurrenceType');
      expect(COMMON_FIELD_MAPPINGS.pattern).toBe('recurrenceType');
    });

    it('should contain expected dependency field mappings', () => {
      expect(COMMON_FIELD_MAPPINGS.dependencies).toBe('dependencyIds');
      expect(COMMON_FIELD_MAPPINGS.dependsOn).toBe('dependencyIds');
      expect(COMMON_FIELD_MAPPINGS.depends_on).toBe('dependencyIds');
      expect(COMMON_FIELD_MAPPINGS.prerequisite).toBe('dependencyIds');
      expect(COMMON_FIELD_MAPPINGS.prerequisites).toBe('dependencyIds');
    });
  });
});
