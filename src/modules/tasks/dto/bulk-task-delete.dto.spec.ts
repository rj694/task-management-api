import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { BulkTaskDeleteDto } from './bulk-task-delete.dto';

describe('BulkTaskDeleteDto Validation', () => {
  it('should accept valid task IDs array', async () => {
    const dto = plainToInstance(BulkTaskDeleteDto, {
      taskIds: [
        '550e8400-e29b-41d4-a716-446655440000',
        '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
        '7ca8c930-4dad-41d1-80b4-00c04fd430c9',
      ],
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('should reject empty taskIds array with clear message', async () => {
    const dto = plainToInstance(BulkTaskDeleteDto, { taskIds: [] });
    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('taskIds');
    expect(errors[0]?.constraints?.arrayNotEmpty).toBe(
      'At least one task ID must be provided in the taskIds array',
    );
  });

  it('should reject non-array taskIds with clear message', async () => {
    const dto = plainToInstance(BulkTaskDeleteDto, { taskIds: 'not-an-array' });
    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('taskIds');
    expect(errors[0]?.constraints?.isArray).toBe(
      'taskIds must be an array of UUID strings',
    );
  });

  it('should reject too many task IDs', async () => {
    const taskIds = Array.from(
      { length: 51 },
      (_, i) => `550e8400-e29b-41d4-a716-44665544${String(i).padStart(4, '0')}`,
    );

    const dto = plainToInstance(BulkTaskDeleteDto, { taskIds });
    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('taskIds');
    expect(errors[0]?.constraints?.arrayMaxSize).toBe(
      'Maximum 50 tasks can be deleted in a single bulk operation',
    );
  });

  it('should reject invalid UUIDs with clear message', async () => {
    const dto = plainToInstance(BulkTaskDeleteDto, {
      taskIds: [
        '550e8400-e29b-41d4-a716-446655440000',
        'invalid-uuid',
        '7ca8c930-4dad-41d1-80b4-00c04fd430c9',
      ],
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('taskIds');
    expect(errors[0]?.constraints?.isUuid).toBe(
      'Each task ID must be a valid UUID format',
    );
  });

  it('should reject mixed valid and invalid UUIDs', async () => {
    const dto = plainToInstance(BulkTaskDeleteDto, {
      taskIds: ['valid-but-wrong-format', 'also-invalid'],
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('taskIds');
    expect(errors[0]?.constraints?.isUuid).toBe(
      'Each task ID must be a valid UUID format',
    );
  });

  it('should accept single task ID', async () => {
    const dto = plainToInstance(BulkTaskDeleteDto, {
      taskIds: ['550e8400-e29b-41d4-a716-446655440000'],
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });
});
