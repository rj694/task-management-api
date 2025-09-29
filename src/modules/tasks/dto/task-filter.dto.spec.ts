import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { TaskStatus, Priority } from '@prisma/client';
import { TaskFilterDto, SortOrder, TaskSortField } from './task-filter.dto';

describe('TaskFilterDto', () => {
  describe('Transformations', () => {
    describe('search field', () => {
      it('should trim search string', () => {
        const plain = { search: '  test search  ' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.search).toBe('test search');
      });

      it('should handle non-string search values', () => {
        const plain = { search: 123 };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.search).toBe(123);
      });

      it('should handle empty search string', () => {
        const plain = { search: '' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.search).toBe('');
      });
    });

    describe('status field', () => {
      it('should convert single status to array', () => {
        const plain = { status: TaskStatus.TODO };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.status).toEqual([TaskStatus.TODO]);
      });

      it('should keep array status as array', () => {
        const plain = { status: [TaskStatus.TODO, TaskStatus.IN_PROGRESS] };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.status).toEqual([TaskStatus.TODO, TaskStatus.IN_PROGRESS]);
      });

      it('should handle empty array', () => {
        const plain = { status: [] };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.status).toEqual([]);
      });
    });

    describe('priority field', () => {
      it('should convert single priority to array', () => {
        const plain = { priority: Priority.HIGH };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.priority).toEqual([Priority.HIGH]);
      });

      it('should keep array priority as array', () => {
        const plain = { priority: [Priority.LOW, Priority.URGENT] };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.priority).toEqual([Priority.LOW, Priority.URGENT]);
      });
    });

    describe('boolean fields transformation', () => {
      it('should transform "true" string to true for unassigned', () => {
        const plain = { unassigned: 'true' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.unassigned).toBe(true);
      });

      it('should keep boolean true as true for unassigned', () => {
        const plain = { unassigned: true };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.unassigned).toBe(true);
      });

      it('should transform "false" string to false for unassigned', () => {
        const plain = { unassigned: 'false' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.unassigned).toBe(false);
      });

      it('should transform overdue string to boolean', () => {
        const plain = { overdue: 'true' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.overdue).toBe(true);
      });

      it('should transform due_today string to boolean', () => {
        const plain = { due_today: 'true' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.due_today).toBe(true);
      });

      it('should transform due_this_week string to boolean', () => {
        const plain = { due_this_week: 'true' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.due_this_week).toBe(true);
      });

      it('should transform include_archived string to boolean', () => {
        const plain = { include_archived: 'true' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.include_archived).toBe(true);
      });
    });

    describe('tag_ids field', () => {
      it('should convert single tag_id to array', () => {
        const tagId = '550e8400-e29b-41d4-a716-446655440000';
        const plain = { tag_ids: tagId };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.tagIds).toEqual([tagId]);
      });

      it('should keep array tag_ids as array', () => {
        const tagIds = [
          '550e8400-e29b-41d4-a716-446655440000',
          '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        ];
        const plain = { tag_ids: tagIds };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.tagIds).toEqual(tagIds);
      });
    });

    describe('number type transformations', () => {
      it('should transform string page number to integer', () => {
        const plain = { page: '5' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.page).toBe(5);
        expect(typeof dto.page).toBe('number');
      });

      it('should transform string limit to integer', () => {
        const plain = { limit: '50' };
        const dto = plainToInstance(TaskFilterDto, plain);
        expect(dto.limit).toBe(50);
        expect(typeof dto.limit).toBe('number');
      });
    });
  });

  describe('Validation', () => {
    it('should validate valid task filter dto', async () => {
      const dto = plainToInstance(TaskFilterDto, {
        search: 'test',
        status: [TaskStatus.TODO],
        priority: [Priority.HIGH],
        assignee_id: '550e8400-e29b-41d4-a716-446655440000',
        page: 1,
        limit: 20,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with defaults', async () => {
      const dto = plainToInstance(TaskFilterDto, {});
      expect(dto.sort_by).toBe(TaskSortField.POSITION);
      expect(dto.sort_order).toBe(SortOrder.ASC);
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(20);

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should fail validation for invalid UUID', async () => {
      const dto = plainToInstance(TaskFilterDto, {
        assigneeId: 'invalid-uuid',
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]?.property).toBe('assigneeId');
    });

    it('should fail validation for invalid page number', async () => {
      const dto = plainToInstance(TaskFilterDto, {
        page: 0,
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]?.property).toBe('page');
    });

    it('should fail validation for limit over 100', async () => {
      const dto = plainToInstance(TaskFilterDto, {
        limit: 150,
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]?.property).toBe('limit');
    });

    it('should fail validation for invalid status', async () => {
      const dto = plainToInstance(TaskFilterDto, {
        status: ['INVALID_STATUS'],
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]?.property).toBe('status');
    });

    it('should fail validation for invalid date format', async () => {
      const dto = plainToInstance(TaskFilterDto, {
        created_after: 'invalid-date',
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0]?.property).toBe('created_after');
    });
  });

  describe('Complex scenarios', () => {
    it('should handle multiple filter criteria with transformations', async () => {
      const plain = {
        search: '  bug fix  ',
        status: TaskStatus.IN_PROGRESS,
        priority: [Priority.HIGH, Priority.URGENT],
        unassigned: 'false',
        overdue: 'true',
        page: '2',
        limit: '10',
      };

      const dto = plainToInstance(TaskFilterDto, plain);
      expect(dto.search).toBe('bug fix');
      expect(dto.status).toEqual([TaskStatus.IN_PROGRESS]);
      expect(dto.priority).toEqual([Priority.HIGH, Priority.URGENT]);
      expect(dto.unassigned).toBe(false);
      expect(dto.overdue).toBe(true);
      expect(dto.page).toBe(2);
      expect(dto.limit).toBe(10);

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });
});
