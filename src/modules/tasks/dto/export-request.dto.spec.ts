import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ExportTasksDto, ExportProjectDto } from './export-request.dto';
import { ExportFormat } from '../constants/export.constants';

describe('ExportRequestDto Validation', () => {
  describe('ExportTasksDto', () => {
    it('should accept valid export formats', async () => {
      const dto1 = plainToInstance(ExportTasksDto, {
        format: ExportFormat.CSV,
      });
      const dto2 = plainToInstance(ExportTasksDto, {
        format: ExportFormat.PDF,
      });

      const errors1 = await validate(dto1);
      const errors2 = await validate(dto2);

      expect(errors1).toHaveLength(0);
      expect(errors2).toHaveLength(0);
    });

    it('should reject invalid export formats with clear error message', async () => {
      const dto = plainToInstance(ExportTasksDto, { format: 'invalid' });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('format');
      expect(errors[0]?.constraints?.isEnum).toBe(
        'format must be one of the following values: csv, pdf',
      );
    });

    it('should use default CSV format when format not provided', () => {
      const dto = plainToInstance(ExportTasksDto, {});
      expect(dto.format).toBe(ExportFormat.CSV);
    });

    it('should accept valid optional fields', async () => {
      const dto = plainToInstance(ExportTasksDto, {
        format: ExportFormat.PDF,
        projectId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        status: ['TODO', 'IN_PROGRESS'],
        dateRange: {
          start: '2024-01-01T00:00:00.000Z',
          end: '2024-12-31T23:59:59.999Z',
        },
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid project ID format', async () => {
      const dto = plainToInstance(ExportTasksDto, {
        projectId: 'invalid-uuid',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('projectId');
    });

    it('should handle multiple validation errors with clear messages', async () => {
      const dto = plainToInstance(ExportTasksDto, {
        format: 'INVALID_FORMAT',
        projectIds: ['550e8400-e29b-41d4-a716-446655440000'], // Invalid field name
        projectId: 'invalid-uuid', // Invalid UUID format
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);

      // Check that format error message is properly populated
      const formatError = errors.find(error => error.property === 'format');
      expect(formatError).toBeDefined();
      expect(formatError?.constraints?.isEnum).toBe(
        'format must be one of the following values: csv, pdf',
      );

      // Check for invalid projectId
      const projectIdError = errors.find(
        error => error.property === 'projectId',
      );
      expect(projectIdError).toBeDefined();
    });

    it('should validate successfully when unknown properties are ignored (application-level validation handles rejection)', async () => {
      // Note: class-validator by default ignores unknown properties
      // The application-level validation pipe (forbidNonWhitelisted: true) handles rejection
      const dto = plainToInstance(ExportTasksDto, {
        format: 'csv',
        projectIds: ['550e8400-e29b-41d4-a716-446655440000'], // Unknown field (ignored by class-validator)
      });

      const errors = await validate(dto);

      // class-validator ignores unknown properties by default
      // The application ValidationPipe with forbidNonWhitelisted: true handles this
      expect(errors.length).toBe(0);
      expect(dto.format).toBe('csv');
    });
  });

  describe('ExportProjectDto', () => {
    it('should accept valid export formats', async () => {
      const dto1 = plainToInstance(ExportProjectDto, {
        format: ExportFormat.CSV,
      });
      const dto2 = plainToInstance(ExportProjectDto, {
        format: ExportFormat.PDF,
      });

      const errors1 = await validate(dto1);
      const errors2 = await validate(dto2);

      expect(errors1).toHaveLength(0);
      expect(errors2).toHaveLength(0);
    });

    it('should reject invalid export formats with clear error message', async () => {
      const dto = plainToInstance(ExportProjectDto, { format: 'xlsx' });
      const errors = await validate(dto);

      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe('format');
      expect(errors[0]?.constraints?.isEnum).toBe(
        'format must be one of the following values: csv, pdf',
      );
    });

    it('should use default PDF format when format not provided', () => {
      const dto = plainToInstance(ExportProjectDto, {});
      expect(dto.format).toBe(ExportFormat.PDF);
    });
  });
});
