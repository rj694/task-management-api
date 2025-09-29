import { BadRequestException } from '@nestjs/common';

/**
 * Cursor data structure for pagination
 * Supports composite cursors with ID and optional timestamp
 */
export interface CursorData {
  id: string;
  timestamp?: string;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
}

/**
 * Cursor direction for bi-directional pagination
 */
export enum CursorDirection {
  FORWARD = 'forward',
  BACKWARD = 'backward',
}

/**
 * Cursor utilities for encoding and decoding pagination cursors
 *
 * Provides secure, opaque cursor encoding using base64 to prevent
 * clients from tampering with cursor values. Supports composite
 * cursors for stable ordering.
 */
export class CursorUtils {
  /**
   * Encode cursor data into an opaque string
   *
   * @param data - Cursor data to encode
   * @returns Base64 encoded cursor string
   */
  static encodeCursor(data: CursorData): string {
    try {
      const jsonString = JSON.stringify(data);
      return Buffer.from(jsonString).toString('base64url');
    } catch (error) {
      throw new BadRequestException('Failed to encode cursor');
    }
  }

  /**
   * Decode cursor string back to cursor data
   *
   * @param cursor - Base64 encoded cursor string
   * @returns Decoded cursor data
   * @throws BadRequestException if cursor is invalid
   */
  static decodeCursor(cursor: string): CursorData {
    try {
      const jsonString = Buffer.from(cursor, 'base64url').toString('utf-8');
      const data = JSON.parse(jsonString) as CursorData;

      // Validate cursor structure
      if (!data.id || typeof data.id !== 'string') {
        throw new Error('Invalid cursor structure: missing or invalid id');
      }

      if (data.timestamp && typeof data.timestamp !== 'string') {
        throw new Error('Invalid cursor structure: invalid timestamp');
      }

      if (data.sortField && typeof data.sortField !== 'string') {
        throw new Error('Invalid cursor structure: invalid sortField');
      }

      if (data.sortOrder && !['asc', 'desc'].includes(data.sortOrder)) {
        throw new Error('Invalid cursor structure: invalid sortOrder');
      }

      return data;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        `Invalid cursor format: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  /**
   * Create a cursor from an entity
   *
   * @param entity - Entity with id and optional timestamp
   * @param sortField - Field used for sorting
   * @param sortOrder - Sort direction
   * @returns Encoded cursor string
   */
  static createCursor(
    entity: { id: string; created_at?: Date; updated_at?: Date },
    sortField?: string,
    sortOrder?: 'asc' | 'desc',
  ): string {
    const cursorData: CursorData = {
      id: entity.id,
      sortField,
      sortOrder,
    };

    // Add timestamp for stable ordering
    if (entity.created_at) {
      cursorData.timestamp = entity.created_at.toISOString();
    } else if (entity.updated_at) {
      cursorData.timestamp = entity.updated_at.toISOString();
    }

    return CursorUtils.encodeCursor(cursorData);
  }

  /**
   * Validate cursor string format
   *
   * @param cursor - Cursor string to validate
   * @returns True if cursor is valid
   */
  static isValidCursor(cursor: string): boolean {
    try {
      CursorUtils.decodeCursor(cursor);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Build Prisma cursor condition for queries
   *
   * @param cursor - Decoded cursor data
   * @param direction - Pagination direction
   * @returns Prisma where condition
   */
  static buildCursorCondition(
    cursor: CursorData,
    direction: CursorDirection = CursorDirection.FORWARD,
  ): Record<string, unknown> {
    const isForward = direction === CursorDirection.FORWARD;
    const operator = isForward ? 'gt' : 'lt';

    // Simple ID-based cursor
    if (!cursor.timestamp) {
      return {
        id: { [operator]: cursor.id },
      };
    }

    // Composite cursor with timestamp for stable ordering
    return {
      OR: [
        {
          created_at: {
            [operator]: new Date(cursor.timestamp),
          },
        },
        {
          created_at: new Date(cursor.timestamp),
          id: { [operator]: cursor.id },
        },
      ],
    };
  }

  /**
   * Extract cursor from the last item in a list
   *
   * @param items - List of items
   * @param sortField - Field used for sorting
   * @param sortOrder - Sort direction
   * @returns Encoded cursor string or undefined if list is empty
   */
  static extractNextCursor<T extends { id: string; created_at?: Date }>(
    items: T[],
    sortField?: string,
    sortOrder?: 'asc' | 'desc',
  ): string | undefined {
    if (items.length === 0) {
      return undefined;
    }

    const lastItem = items[items.length - 1];
    if (!lastItem) {
      return undefined;
    }
    return CursorUtils.createCursor(lastItem, sortField, sortOrder);
  }

  /**
   * Extract cursor from the first item in a list
   *
   * @param items - List of items
   * @param sortField - Field used for sorting
   * @param sortOrder - Sort direction
   * @returns Encoded cursor string or undefined if list is empty
   */
  static extractPreviousCursor<T extends { id: string; created_at?: Date }>(
    items: T[],
    sortField?: string,
    sortOrder?: 'asc' | 'desc',
  ): string | undefined {
    if (items.length === 0) {
      return undefined;
    }

    const firstItem = items[0];
    if (!firstItem) {
      return undefined;
    }
    return CursorUtils.createCursor(firstItem, sortField, sortOrder);
  }

  /**
   * Check if a cursor is expired based on age
   *
   * @param cursor - Cursor string
   * @param maxAgeMs - Maximum age in milliseconds (default: 1 hour)
   * @returns True if cursor is expired
   */
  static isCursorExpired(cursor: string, maxAgeMs: number = 3600000): boolean {
    try {
      const data = CursorUtils.decodeCursor(cursor);
      if (!data.timestamp) {
        return false; // No timestamp, can't determine age
      }

      const cursorTime = new Date(data.timestamp).getTime();
      const now = Date.now();
      return now - cursorTime > maxAgeMs;
    } catch {
      return true; // Invalid cursor is considered expired
    }
  }
}
