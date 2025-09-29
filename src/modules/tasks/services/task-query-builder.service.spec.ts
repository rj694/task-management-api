import { Test, TestingModule } from '@nestjs/testing';
import { TaskQueryBuilderService } from './task-query-builder.service';
import { TaskFilterDto, TaskSortField, SortOrder } from '../dto';
import { CursorDirection } from '@common/pagination/cursor.utils';
import { PaginationType } from '@common/interfaces/pagination.interface';

describe('TaskQueryBuilderService', () => {
  let service: TaskQueryBuilderService;

  // Helper function to create TaskFilterDto instances with required methods
  const createTaskFilterDto = (
    data: Partial<TaskFilterDto> = {},
  ): TaskFilterDto => {
    const dto = Object.assign(new TaskFilterDto(), data);
    return dto;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [TaskQueryBuilderService],
    }).compile();

    service = module.get<TaskQueryBuilderService>(TaskQueryBuilderService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('buildWhereClause', () => {
    it('should build basic where clause with project ID', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto();

      const where = service.buildWhereClause(projectId, filters);

      expect(where).toEqual({
        project_id: projectId,
        is_archived: false,
      });
    });

    it('should include archived tasks when requested', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        include_archived: true,
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where).toEqual({
        project_id: projectId,
      });
      expect(where.is_archived).toBeUndefined();
    });

    it('should add search filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        search: 'bug fix',
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where).toEqual({
        project_id: projectId,
        is_archived: false,
        OR: [
          { title: { contains: 'bug fix', mode: 'insensitive' } },
          { description: { contains: 'bug fix', mode: 'insensitive' } },
        ],
      });
    });

    it('should add status filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        status: ['TODO', 'IN_PROGRESS'],
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.status).toEqual({ in: ['TODO', 'IN_PROGRESS'] });
    });

    it('should add priority filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        priority: ['HIGH', 'URGENT'],
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.priority).toEqual({ in: ['HIGH', 'URGENT'] });
    });

    it('should add assignee filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        assigneeId: 'user-456',
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.assignee_id).toBe('user-456');
    });

    it('should add unassigned filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        unassigned: true,
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.assignee_id).toBeNull();
    });

    it('should add creator filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        creatorId: 'creator-789',
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.creator_id).toBe('creator-789');
    });

    it('should add tag filters', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        tagIds: ['tag-1', 'tag-2'],
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.tags).toEqual({
        every: {
          tag_id: { in: ['tag-1', 'tag-2'] },
        },
      });
    });

    it('should add date range filters', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        created_after: '2024-01-01T00:00:00Z',
        created_before: '2024-12-31T23:59:59Z',
        due_after: '2024-06-01T00:00:00Z',
        due_before: '2024-06-30T23:59:59Z',
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.created_at).toEqual({
        gte: new Date('2024-01-01T00:00:00Z'),
        lte: new Date('2024-12-31T23:59:59Z'),
      });
      expect(where.due_date).toEqual({
        gte: new Date('2024-06-01T00:00:00Z'),
        lte: new Date('2024-06-30T23:59:59Z'),
      });
    });

    it('should add overdue filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        overdue: true,
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.AND).toBeDefined();
      expect(Array.isArray(where.AND)).toBe(true);
      const andConditions = where.AND as any[];
      expect(andConditions).toHaveLength(2);
      expect(andConditions[0]).toHaveProperty('due_date.lt');
      expect(andConditions[1]).toEqual({ status: { not: 'COMPLETED' } });
    });

    it('should add parent task filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        parentId: 'parent-task-id',
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.parent_id).toBe('parent-task-id');
    });

    it('should add has_subtasks filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        has_subtasks: true,
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.children).toEqual({
        some: {},
      });
    });

    it('should add root task filter', () => {
      const projectId = 'project-123';
      const filters: TaskFilterDto = createTaskFilterDto({
        is_root_task: true,
      });

      const where = service.buildWhereClause(projectId, filters);

      expect(where.parent_id).toBeNull();
    });
  });

  describe('buildOrderByClause', () => {
    it('should default to position ascending', () => {
      const orderBy = service.buildOrderByClause();

      expect(orderBy).toEqual({
        position: 'asc',
      });
    });

    it('should build order by created_at', () => {
      const orderBy = service.buildOrderByClause(
        TaskSortField.CREATED_AT,
        SortOrder.DESC,
      );

      expect(orderBy).toEqual({
        created_at: 'desc',
      });
    });

    it('should build order by due_date', () => {
      const orderBy = service.buildOrderByClause(
        TaskSortField.DUE_DATE,
        SortOrder.ASC,
      );

      expect(orderBy).toEqual({
        due_date: 'asc',
      });
    });

    it('should build order by priority', () => {
      const orderBy = service.buildOrderByClause(
        TaskSortField.PRIORITY,
        SortOrder.ASC,
      );

      expect(orderBy).toEqual({
        priority: 'asc',
      });
    });

    it('should build order by title', () => {
      const orderBy = service.buildOrderByClause(
        TaskSortField.TITLE,
        SortOrder.DESC,
      );

      expect(orderBy).toEqual({
        title: 'desc',
      });
    });
  });

  describe('buildPaginationParams', () => {
    it('should build pagination with defaults', () => {
      const params = service.buildPaginationParams();

      expect(params).toEqual({
        skip: 0,
        take: 20,
      });
    });

    it('should build pagination for specific page', () => {
      const params = service.buildPaginationParams(3, 10);

      expect(params).toEqual({
        skip: 20, // (3 - 1) * 10
        take: 10,
      });
    });

    it('should handle first page correctly', () => {
      const params = service.buildPaginationParams(1, 15);

      expect(params).toEqual({
        skip: 0,
        take: 15,
      });
    });
  });

  describe('calculatePaginationMeta', () => {
    it('should calculate pagination metadata', () => {
      const meta = service.calculatePaginationMeta(100, 2, 10);

      expect(meta).toEqual({
        page: 2,
        limit: 10,
        total: 100,
        total_pages: 10,
        has_next: true,
        has_previous: true,
      });
    });

    it('should handle first page', () => {
      const meta = service.calculatePaginationMeta(50, 1, 25);

      expect(meta).toEqual({
        page: 1,
        limit: 25,
        total: 50,
        total_pages: 2,
        has_next: true,
        has_previous: false,
      });
    });

    it('should handle last page', () => {
      const meta = service.calculatePaginationMeta(48, 3, 20);

      expect(meta).toEqual({
        page: 3,
        limit: 20,
        total: 48,
        total_pages: 3,
        has_next: false,
        has_previous: true,
      });
    });

    it('should handle single page', () => {
      const meta = service.calculatePaginationMeta(15, 1, 20);

      expect(meta).toEqual({
        page: 1,
        limit: 20,
        total: 15,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      });
    });
  });

  describe('getAppliedFiltersSummary', () => {
    it('should return empty object for no filters', () => {
      const filters: TaskFilterDto = createTaskFilterDto({});
      const summary = service.getAppliedFiltersSummary(filters);

      expect(summary).toEqual({});
    });

    it('should include all applied filters', () => {
      const filters: TaskFilterDto = createTaskFilterDto({
        search: 'test search',
        status: ['TODO', 'IN_PROGRESS'],
        priority: ['HIGH'],
        assigneeId: 'user-123',
        creatorId: 'creator-456',
        unassigned: true, // Change to true so it gets included in summary
        tagIds: ['tag-1', 'tag-2'],
        created_after: '2024-01-01T00:00:00Z',
        overdue: true,
        include_archived: true,
      });

      const summary = service.getAppliedFiltersSummary(filters);

      expect(summary).toEqual({
        search: 'test search',
        status: ['TODO', 'IN_PROGRESS'],
        priority: ['HIGH'],
        assigneeId: 'user-123',
        creatorId: 'creator-456',
        unassigned: true,
        tagIds: ['tag-1', 'tag-2'],
        created_after: '2024-01-01T00:00:00Z',
        overdue: true,
        include_archived: true,
      });
    });

    it('should exclude undefined values', () => {
      const filters: TaskFilterDto = createTaskFilterDto({
        search: 'test',
        status: undefined,
        assigneeId: undefined,
        overdue: true,
      });

      const summary = service.getAppliedFiltersSummary(filters);

      expect(summary).toEqual({
        search: 'test',
        overdue: true,
      });
    });
  });

  describe('buildCursorWhereClause', () => {
    it('should build cursor condition for created_at field', () => {
      // Create a valid cursor using CursorUtils.encodeCursor
      const cursorData = {
        id: 'task-123',
        timestamp: '2024-01-15T10:30:00.000Z',
      };

      // Import CursorUtils properly
      const { CursorUtils } = require('@common/pagination/cursor.utils');
      const cursor = CursorUtils.encodeCursor(cursorData);

      const where = service.buildCursorWhereClause(
        cursor,
        TaskSortField.CREATED_AT,
      );

      expect(where).toEqual({
        OR: [
          {
            created_at: {
              gt: new Date('2024-01-15T10:30:00.000Z'),
            },
          },
          {
            created_at: new Date('2024-01-15T10:30:00.000Z'),
            id: { gt: 'task-123' },
          },
        ],
      });
    });

    it('should fallback to ID-based cursor for enum fields', () => {
      // Create a valid cursor using CursorUtils.encodeCursor
      const cursorData = {
        id: 'task-789',
      };

      const { CursorUtils } = require('@common/pagination/cursor.utils');
      const cursor = CursorUtils.encodeCursor(cursorData);

      const where = service.buildCursorWhereClause(
        cursor,
        TaskSortField.PRIORITY,
      );

      expect(where).toEqual({
        id: { gt: 'task-789' },
      });
    });

    it('should handle position field cursor', () => {
      const cursorData = {
        id: 'task-position',
        position: 10,
      };

      const { CursorUtils } = require('@common/pagination/cursor.utils');
      const cursor = CursorUtils.encodeCursor(cursorData);

      const where = service.buildCursorWhereClause(
        cursor,
        TaskSortField.POSITION,
      );

      expect(where).toEqual({
        OR: [
          {
            position: { gt: 10 },
          },
          {
            position: 10,
            id: { gt: 'task-position' },
          },
        ],
      });
    });
  });

  describe('buildCursorPaginationParams', () => {
    it('should build forward pagination params', () => {
      const params = service.buildCursorPaginationParams(
        10,
        CursorDirection.FORWARD,
      );

      expect(params).toEqual({
        take: 11, // limit + 1 to check for more
      });
    });

    it('should build backward pagination params', () => {
      const params = service.buildCursorPaginationParams(
        15,
        CursorDirection.BACKWARD,
      );

      expect(params).toEqual({
        take: -16, // -(limit + 1) for backward
      });
    });

    it('should use default limit', () => {
      const params = service.buildCursorPaginationParams();

      expect(params).toEqual({
        take: 21, // default 20 + 1
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });
});
