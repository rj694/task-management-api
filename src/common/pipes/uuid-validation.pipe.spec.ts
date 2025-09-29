import { ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { UuidValidationPipe } from './uuid-validation.pipe';

describe('UuidValidationPipe', () => {
  let pipe: UuidValidationPipe;

  beforeEach(() => {
    pipe = new UuidValidationPipe();
  });

  it('should be defined', () => {
    expect(pipe).toBeDefined();
  });

  describe('transform', () => {
    const mockMetadata: ArgumentMetadata = {
      type: 'param',
      metatype: String,
      data: 'id',
    };

    it('should pass valid UUID', () => {
      const validUuid = '550e8400-e29b-41d4-a716-446655440000';
      const result = pipe.transform(validUuid, mockMetadata);
      expect(result).toBe(validUuid);
    });

    it('should pass another valid UUID format', () => {
      const validUuid = '6ba7b810-9dad-41d1-80b4-00c04fd430c8'; // Changed to version 4
      const result = pipe.transform(validUuid, mockMetadata);
      expect(result).toBe(validUuid);
    });

    it('should throw BadRequestException for invalid UUID', () => {
      const invalidUuid = 'not-a-uuid';
      expect(() => pipe.transform(invalidUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(invalidUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for empty string', () => {
      expect(() => pipe.transform('', mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform('', mockMetadata)).toThrow('id is required');
    });

    it('should throw BadRequestException for undefined value', () => {
      expect(() =>
        pipe.transform(undefined as unknown as string, mockMetadata),
      ).toThrow(BadRequestException);
      expect(() =>
        pipe.transform(undefined as unknown as string, mockMetadata),
      ).toThrow('id is required');
    });

    it('should use default parameter name when metadata.data is not provided', () => {
      const metadataWithoutData: ArgumentMetadata = {
        type: 'param',
        metatype: String,
      };

      expect(() => pipe.transform('', metadataWithoutData)).toThrow(
        'Parameter is required',
      );
      expect(() => pipe.transform('invalid-uuid', metadataWithoutData)).toThrow(
        'Parameter must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for malformed UUID', () => {
      const malformedUuid = '550e8400-e29b-41d4-a716-44665544000'; // Missing last digit
      expect(() => pipe.transform(malformedUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(malformedUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for UUID with invalid characters', () => {
      const invalidCharUuid = '550e8400-e29b-41d4-a716-44665544000g'; // 'g' is invalid
      expect(() => pipe.transform(invalidCharUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
    });

    it('should pass UUID with all same digits (repetitive pattern)', () => {
      const repetitiveUuid = '11111111-1111-4111-8111-111111111111'; // Changed to version 4
      const result = pipe.transform(repetitiveUuid, mockMetadata);
      expect(result).toBe(repetitiveUuid);
    });

    it('should throw BadRequestException for UUID with version 1 (even with zeros)', () => {
      const zeroUuid = '00000000-0000-1000-8000-000000000000'; // Version 1, should be rejected
      expect(() => pipe.transform(zeroUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(zeroUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for UUID with version 1 (even with fs)', () => {
      const fUuid = 'ffffffff-ffff-1fff-bfff-ffffffffffff'; // Version 1, should be rejected
      expect(() => pipe.transform(fUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(fUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should pass uppercase UUID', () => {
      const upperUuid = '550E8400-E29B-41D4-A716-446655440000';
      const result = pipe.transform(upperUuid, mockMetadata);
      expect(result).toBe(upperUuid);
    });

    it('should pass mixed case UUID', () => {
      const mixedUuid = '550e8400-E29B-41d4-A716-446655440000';
      const result = pipe.transform(mixedUuid, mockMetadata);
      expect(result).toBe(mixedUuid);
    });

    it('should throw BadRequestException for UUID version 1', () => {
      const v1Uuid = '550e8400-e29b-11d4-a716-446655440000';
      expect(() => pipe.transform(v1Uuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(v1Uuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for UUID version 2', () => {
      const v2Uuid = '550e8400-e29b-21d4-a716-446655440000';
      expect(() => pipe.transform(v2Uuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(v2Uuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for UUID version 3', () => {
      const v3Uuid = '550e8400-e29b-31d4-a716-446655440000';
      expect(() => pipe.transform(v3Uuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(v3Uuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should pass UUID version 4', () => {
      const v4Uuid = '550e8400-e29b-41d4-a716-446655440000';
      const result = pipe.transform(v4Uuid, mockMetadata);
      expect(result).toBe(v4Uuid);
    });

    it('should throw BadRequestException for UUID version 5', () => {
      const v5Uuid = '550e8400-e29b-51d4-a716-446655440000';
      expect(() => pipe.transform(v5Uuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(v5Uuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for invalid version (0)', () => {
      const invalidVersionUuid = '550e8400-e29b-01d4-a716-446655440000';
      expect(() => pipe.transform(invalidVersionUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(invalidVersionUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for nil UUID', () => {
      const nilUuid = '00000000-0000-0000-0000-000000000000';
      expect(() => pipe.transform(nilUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(nilUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for invalid version (6)', () => {
      const invalidVersionUuid = '550e8400-e29b-61d4-a716-446655440000';
      expect(() => pipe.transform(invalidVersionUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(invalidVersionUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for invalid variant bits', () => {
      const invalidVariantUuid = '550e8400-e29b-41d4-7716-446655440000'; // Should be 8, 9, a, or b
      expect(() => pipe.transform(invalidVariantUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(invalidVariantUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should accept all valid variant bits (8, 9, a, b)', () => {
      const variant8 = '550e8400-e29b-41d4-8716-446655440000';
      const variant9 = '550e8400-e29b-41d4-9716-446655440000';
      const variantA = '550e8400-e29b-41d4-a716-446655440000';
      const variantB = '550e8400-e29b-41d4-b716-446655440000';

      expect(pipe.transform(variant8, mockMetadata)).toBe(variant8);
      expect(pipe.transform(variant9, mockMetadata)).toBe(variant9);
      expect(pipe.transform(variantA, mockMetadata)).toBe(variantA);
      expect(pipe.transform(variantB, mockMetadata)).toBe(variantB);
    });

    it('should throw BadRequestException for UUID without hyphens', () => {
      const noHyphensUuid = '550e8400e29b41d4a716446655440000';
      expect(() => pipe.transform(noHyphensUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
      expect(() => pipe.transform(noHyphensUuid, mockMetadata)).toThrow(
        'id must be a valid UUID version 4',
      );
    });

    it('should throw BadRequestException for UUID with extra characters', () => {
      const extraCharsUuid = '550e8400-e29b-41d4-a716-446655440000-extra';
      expect(() => pipe.transform(extraCharsUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for UUID with wrong hyphen positions', () => {
      const wrongHyphensUuid = '550e84-00-e29b-41d4-a716-446655440000';
      expect(() => pipe.transform(wrongHyphensUuid, mockMetadata)).toThrow(
        BadRequestException,
      );
    });
  });
});
