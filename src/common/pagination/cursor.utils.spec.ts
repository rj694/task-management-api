import { BadRequestException } from '@nestjs/common';
import { CursorUtils, CursorDirection, CursorData } from './cursor.utils';

describe('CursorUtils', () => {
  describe('encodeCursor', () => {
    it('should encode cursor data to base64url string', () => {
      const cursorData: CursorData = {
        id: 'test-id-123',
        timestamp: '2024-01-15T10:30:00.000Z',
        sortField: 'created_at',
        sortOrder: 'asc',
      };

      const encoded = CursorUtils.encodeCursor(cursorData);

      expect(encoded).toBeDefined();
      expect(typeof encoded).toBe('string');
      expect(encoded.length).toBeGreaterThan(0);
      // Should be base64url encoded (no padding, URL-safe)
      expect(encoded).not.toContain('=');
      expect(encoded).not.toContain('+');
      expect(encoded).not.toContain('/');
    });

    it('should handle cursor data without timestamp', () => {
      const cursorData: CursorData = {
        id: 'test-id-456',
        sortField: 'position',
        sortOrder: 'desc',
      };

      const encoded = CursorUtils.encodeCursor(cursorData);

      expect(encoded).toBeDefined();
      expect(typeof encoded).toBe('string');
    });

    it('should throw BadRequestException for invalid data', () => {
      const invalidData = { invalid: 'data' } as any;

      // Mock JSON.stringify to throw
      const originalStringify = JSON.stringify;
      jest.spyOn(JSON, 'stringify').mockImplementationOnce(() => {
        throw new Error('Stringify failed');
      });

      expect(() => CursorUtils.encodeCursor(invalidData)).toThrow(
        BadRequestException,
      );

      // Restore original implementation
      JSON.stringify = originalStringify;
    });
  });

  describe('decodeCursor', () => {
    it('should decode valid cursor string', () => {
      const originalData: CursorData = {
        id: 'test-id-789',
        timestamp: '2024-01-15T10:30:00.000Z',
        sortField: 'title',
        sortOrder: 'asc',
      };

      const encoded = CursorUtils.encodeCursor(originalData);
      const decoded = CursorUtils.decodeCursor(encoded);

      expect(decoded).toEqual(originalData);
    });

    it('should decode cursor without optional fields', () => {
      const originalData: CursorData = {
        id: 'simple-id',
      };

      const encoded = CursorUtils.encodeCursor(originalData);
      const decoded = CursorUtils.decodeCursor(encoded);

      expect(decoded).toEqual(originalData);
      expect(decoded.id).toBe('simple-id');
      expect(decoded.timestamp).toBeUndefined();
      expect(decoded.sortField).toBeUndefined();
      expect(decoded.sortOrder).toBeUndefined();
    });

    it('should throw BadRequestException for invalid base64', () => {
      const invalidCursor = 'invalid-base64-string!@#';

      expect(() => CursorUtils.decodeCursor(invalidCursor)).toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for invalid JSON', () => {
      const invalidJson = Buffer.from('invalid json', 'utf-8').toString(
        'base64url',
      );

      expect(() => CursorUtils.decodeCursor(invalidJson)).toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for missing id', () => {
      const invalidData = { timestamp: '2024-01-15T10:30:00.000Z' };
      const encoded = Buffer.from(
        JSON.stringify(invalidData),
        'utf-8',
      ).toString('base64url');

      expect(() => CursorUtils.decodeCursor(encoded)).toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for invalid timestamp type', () => {
      const invalidData = { id: 'test-id', timestamp: 123 };
      const encoded = Buffer.from(
        JSON.stringify(invalidData),
        'utf-8',
      ).toString('base64url');

      expect(() => CursorUtils.decodeCursor(encoded)).toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for invalid sortOrder', () => {
      const invalidData = { id: 'test-id', sortOrder: 'invalid' };
      const encoded = Buffer.from(
        JSON.stringify(invalidData),
        'utf-8',
      ).toString('base64url');

      expect(() => CursorUtils.decodeCursor(encoded)).toThrow(
        BadRequestException,
      );
    });
  });

  describe('createCursor', () => {
    it('should create cursor from entity with created_at', () => {
      const entity = {
        id: 'entity-123',
        created_at: new Date('2024-01-15T10:30:00.000Z'),
      };

      const cursor = CursorUtils.createCursor(entity, 'created_at', 'asc');
      const decoded = CursorUtils.decodeCursor(cursor);

      expect(decoded.id).toBe('entity-123');
      expect(decoded.timestamp).toBe('2024-01-15T10:30:00.000Z');
      expect(decoded.sortField).toBe('created_at');
      expect(decoded.sortOrder).toBe('asc');
    });

    it('should create cursor from entity with updated_at', () => {
      const entity = {
        id: 'entity-456',
        updated_at: new Date('2024-01-15T11:45:00.000Z'),
      };

      const cursor = CursorUtils.createCursor(entity, 'title', 'desc');
      const decoded = CursorUtils.decodeCursor(cursor);

      expect(decoded.id).toBe('entity-456');
      expect(decoded.timestamp).toBe('2024-01-15T11:45:00.000Z');
      expect(decoded.sortField).toBe('title');
      expect(decoded.sortOrder).toBe('desc');
    });

    it('should create cursor without timestamp when no dates available', () => {
      const entity = {
        id: 'entity-789',
      };

      const cursor = CursorUtils.createCursor(entity);
      const decoded = CursorUtils.decodeCursor(cursor);

      expect(decoded.id).toBe('entity-789');
      expect(decoded.timestamp).toBeUndefined();
      expect(decoded.sortField).toBeUndefined();
      expect(decoded.sortOrder).toBeUndefined();
    });

    it('should prefer created_at over updated_at', () => {
      const entity = {
        id: 'entity-preference',
        created_at: new Date('2024-01-15T10:00:00.000Z'),
        updated_at: new Date('2024-01-15T11:00:00.000Z'),
      };

      const cursor = CursorUtils.createCursor(entity);
      const decoded = CursorUtils.decodeCursor(cursor);

      expect(decoded.timestamp).toBe('2024-01-15T10:00:00.000Z');
    });
  });

  describe('isValidCursor', () => {
    it('should return true for valid cursor', () => {
      const cursorData: CursorData = {
        id: 'valid-id',
        timestamp: '2024-01-15T10:30:00.000Z',
      };
      const cursor = CursorUtils.encodeCursor(cursorData);

      expect(CursorUtils.isValidCursor(cursor)).toBe(true);
    });

    it('should return false for invalid cursor', () => {
      const invalidCursor = 'definitely-not-valid';

      expect(CursorUtils.isValidCursor(invalidCursor)).toBe(false);
    });

    it('should return false for empty string', () => {
      expect(CursorUtils.isValidCursor('')).toBe(false);
    });
  });

  describe('buildCursorCondition', () => {
    it('should build forward cursor condition for simple ID', () => {
      const cursorData: CursorData = {
        id: 'cursor-id-123',
      };

      const condition = CursorUtils.buildCursorCondition(
        cursorData,
        CursorDirection.FORWARD,
      );

      expect(condition).toEqual({
        id: { gt: 'cursor-id-123' },
      });
    });

    it('should build backward cursor condition for simple ID', () => {
      const cursorData: CursorData = {
        id: 'cursor-id-456',
      };

      const condition = CursorUtils.buildCursorCondition(
        cursorData,
        CursorDirection.BACKWARD,
      );

      expect(condition).toEqual({
        id: { lt: 'cursor-id-456' },
      });
    });

    it('should build forward composite cursor condition with timestamp', () => {
      const cursorData: CursorData = {
        id: 'cursor-id-789',
        timestamp: '2024-01-15T10:30:00.000Z',
      };

      const condition = CursorUtils.buildCursorCondition(
        cursorData,
        CursorDirection.FORWARD,
      );

      expect(condition).toEqual({
        OR: [
          {
            created_at: {
              gt: new Date('2024-01-15T10:30:00.000Z'),
            },
          },
          {
            created_at: new Date('2024-01-15T10:30:00.000Z'),
            id: { gt: 'cursor-id-789' },
          },
        ],
      });
    });

    it('should build backward composite cursor condition with timestamp', () => {
      const cursorData: CursorData = {
        id: 'cursor-id-abc',
        timestamp: '2024-01-15T09:15:00.000Z',
      };

      const condition = CursorUtils.buildCursorCondition(
        cursorData,
        CursorDirection.BACKWARD,
      );

      expect(condition).toEqual({
        OR: [
          {
            created_at: {
              lt: new Date('2024-01-15T09:15:00.000Z'),
            },
          },
          {
            created_at: new Date('2024-01-15T09:15:00.000Z'),
            id: { lt: 'cursor-id-abc' },
          },
        ],
      });
    });
  });

  describe('extractNextCursor', () => {
    it('should extract cursor from last item in list', () => {
      const items = [
        { id: 'item-1', created_at: new Date('2024-01-15T10:00:00.000Z') },
        { id: 'item-2', created_at: new Date('2024-01-15T11:00:00.000Z') },
        { id: 'item-3', created_at: new Date('2024-01-15T12:00:00.000Z') },
      ];

      const cursor = CursorUtils.extractNextCursor(items, 'created_at', 'asc');
      const decoded = CursorUtils.decodeCursor(cursor!);

      expect(decoded.id).toBe('item-3');
      expect(decoded.timestamp).toBe('2024-01-15T12:00:00.000Z');
      expect(decoded.sortField).toBe('created_at');
      expect(decoded.sortOrder).toBe('asc');
    });

    it('should return undefined for empty list', () => {
      const cursor = CursorUtils.extractNextCursor([]);

      expect(cursor).toBeUndefined();
    });
  });

  describe('extractPreviousCursor', () => {
    it('should extract cursor from first item in list', () => {
      const items = [
        { id: 'item-a', created_at: new Date('2024-01-15T08:00:00.000Z') },
        { id: 'item-b', created_at: new Date('2024-01-15T09:00:00.000Z') },
        { id: 'item-c', created_at: new Date('2024-01-15T10:00:00.000Z') },
      ];

      const cursor = CursorUtils.extractPreviousCursor(
        items,
        'created_at',
        'desc',
      );
      const decoded = CursorUtils.decodeCursor(cursor!);

      expect(decoded.id).toBe('item-a');
      expect(decoded.timestamp).toBe('2024-01-15T08:00:00.000Z');
      expect(decoded.sortField).toBe('created_at');
      expect(decoded.sortOrder).toBe('desc');
    });

    it('should return undefined for empty list', () => {
      const cursor = CursorUtils.extractPreviousCursor([]);

      expect(cursor).toBeUndefined();
    });
  });

  describe('isCursorExpired', () => {
    it('should return false for non-expired cursor', () => {
      const recentTime = new Date(Date.now() - 30 * 60 * 1000); // 30 minutes ago
      const cursorData: CursorData = {
        id: 'recent-id',
        timestamp: recentTime.toISOString(),
      };
      const cursor = CursorUtils.encodeCursor(cursorData);

      const isExpired = CursorUtils.isCursorExpired(cursor, 60 * 60 * 1000); // 1 hour max age

      expect(isExpired).toBe(false);
    });

    it('should return true for expired cursor', () => {
      const oldTime = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
      const cursorData: CursorData = {
        id: 'old-id',
        timestamp: oldTime.toISOString(),
      };
      const cursor = CursorUtils.encodeCursor(cursorData);

      const isExpired = CursorUtils.isCursorExpired(cursor, 60 * 60 * 1000); // 1 hour max age

      expect(isExpired).toBe(true);
    });

    it('should return false for cursor without timestamp', () => {
      const cursorData: CursorData = {
        id: 'no-timestamp-id',
      };
      const cursor = CursorUtils.encodeCursor(cursorData);

      const isExpired = CursorUtils.isCursorExpired(cursor);

      expect(isExpired).toBe(false);
    });

    it('should return true for invalid cursor', () => {
      const invalidCursor = 'invalid-cursor-string';

      const isExpired = CursorUtils.isCursorExpired(invalidCursor);

      expect(isExpired).toBe(true);
    });

    it('should use default max age of 1 hour', () => {
      const oldTime = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
      const cursorData: CursorData = {
        id: 'default-test-id',
        timestamp: oldTime.toISOString(),
      };
      const cursor = CursorUtils.encodeCursor(cursorData);

      const isExpired = CursorUtils.isCursorExpired(cursor); // No max age specified

      expect(isExpired).toBe(true);
    });
  });
});
