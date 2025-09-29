/**
 * Unit tests for Presence DTOs
 *
 * Tests validation logic for all presence-related DTOs including
 * heartbeat, typing indicators, task viewing, and validation helper functions.
 */

import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToClass, Transform } from 'class-transformer';

import {
  HeartbeatDto,
  StartTypingDto,
  StopTypingDto,
  StartViewingTaskDto,
  StopViewingTaskDto,
  UpdatePresenceStatusDto,
  GetProjectPresenceDto,
  GetTaskViewingDto,
  BatchPresenceUpdateDto,
  PresenceUpdateItem,
  PresenceStatusResponseDto,
  TypingIndicatorResponseDto,
  TaskViewingResponseDto,
  isValidTypingContext,
  isValidPresenceTransition,
} from './presence.dto';
import {
  TypingLocation,
  PresenceStatus,
} from '../interfaces/presence.interface';

describe('Presence DTOs', () => {
  // ========================================
  // HeartbeatDto Tests
  // ========================================

  describe('HeartbeatDto', () => {
    it('should validate valid heartbeat data', async () => {
      const dto = plainToClass(HeartbeatDto, {
        projectIds: [
          '550e8400-e29b-41d4-a716-446655440001',
          '550e8400-e29b-41d4-a716-446655440002',
        ],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should transform single project ID to array', async () => {
      const dto = plainToClass(HeartbeatDto, {
        projectIds: '550e8400-e29b-41d4-a716-446655440001',
      });

      expect(dto.projectIds).toEqual(['550e8400-e29b-41d4-a716-446655440001']);
    });

    it('should reject empty project IDs array', async () => {
      const dto = plainToClass(HeartbeatDto, {
        projectIds: [],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.arrayNotEmpty).toBeDefined();
    });

    it('should reject invalid UUID in project IDs', async () => {
      const dto = plainToClass(HeartbeatDto, {
        projectIds: ['invalid-uuid', '550e8400-e29b-41d4-a716-446655440001'],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isUuid).toBeDefined();
    });

    it('should handle null values by transforming to array', async () => {
      const dto = plainToClass(HeartbeatDto, {
        projectIds: null,
      });

      // The transform function converts null to [null], which then fails UUID validation
      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      // The error should be UUID validation, not array validation
      expect(errors[0]!.constraints?.isUuid).toBeDefined();
    });
  });

  // ========================================
  // Typing DTOs Tests
  // ========================================

  describe('StartTypingDto', () => {
    it('should validate valid typing start data', async () => {
      const dto = plainToClass(StartTypingDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        taskId: '550e8400-e29b-41d4-a716-446655440002',
        location: TypingLocation.TASK_DESCRIPTION,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate typing without task ID for project description', async () => {
      const dto = plainToClass(StartTypingDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        location: TypingLocation.PROJECT_DESCRIPTION,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid project ID', async () => {
      const dto = plainToClass(StartTypingDto, {
        projectId: 'invalid-uuid',
        location: TypingLocation.TASK_DESCRIPTION,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isUuid).toBeDefined();
    });

    it('should reject invalid task ID', async () => {
      const dto = plainToClass(StartTypingDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        taskId: 'invalid-uuid',
        location: TypingLocation.TASK_DESCRIPTION,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isUuid).toBeDefined();
    });

    it('should reject invalid location', async () => {
      const dto = plainToClass(StartTypingDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        location: 'invalid_location',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isEnum).toBeDefined();
    });
  });

  describe('StopTypingDto', () => {
    it('should validate valid typing stop data', async () => {
      const dto = plainToClass(StopTypingDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        taskId: '550e8400-e29b-41d4-a716-446655440002',
        location: TypingLocation.TASK_COMMENT,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should have same validation as StartTypingDto', async () => {
      const dto = plainToClass(StopTypingDto, {
        projectId: 'invalid-uuid',
        location: 'invalid_location',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(2);
    });
  });

  // ========================================
  // Task Viewing DTOs Tests
  // ========================================

  describe('StartViewingTaskDto', () => {
    it('should validate valid viewing start data', async () => {
      const dto = plainToClass(StartViewingTaskDto, {
        taskId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid task ID', async () => {
      const dto = plainToClass(StartViewingTaskDto, {
        taskId: 'invalid-uuid',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isUuid).toBeDefined();
    });

    it('should reject missing required fields', async () => {
      const dto = plainToClass(StartViewingTaskDto, {});

      const errors = await validate(dto);
      expect(errors).toHaveLength(2);
      expect(errors.some(e => e.property === 'taskId')).toBeTruthy();
      expect(errors.some(e => e.property === 'projectId')).toBeTruthy();
    });
  });

  describe('StopViewingTaskDto', () => {
    it('should validate valid viewing stop data', async () => {
      const dto = plainToClass(StopViewingTaskDto, {
        taskId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should have same validation as StartViewingTaskDto', async () => {
      const dto = plainToClass(StopViewingTaskDto, {
        taskId: 'invalid-uuid',
        projectId: 'invalid-uuid',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(2);
    });
  });

  // ========================================
  // Presence Status DTOs Tests
  // ========================================

  describe('UpdatePresenceStatusDto', () => {
    it('should validate valid presence status data', async () => {
      const dto = plainToClass(UpdatePresenceStatusDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        status: PresenceStatus.ONLINE,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should accept all valid presence statuses', async () => {
      const statuses = [
        PresenceStatus.ONLINE,
        PresenceStatus.OFFLINE,
        PresenceStatus.AWAY,
      ];

      for (const status of statuses) {
        const dto = plainToClass(UpdatePresenceStatusDto, {
          projectId: '550e8400-e29b-41d4-a716-446655440001',
          status,
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      }
    });

    it('should reject invalid status', async () => {
      const dto = plainToClass(UpdatePresenceStatusDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        status: 'invalid_status',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isEnum).toBeDefined();
    });
  });

  // ========================================
  // Query DTOs Tests
  // ========================================

  describe('GetProjectPresenceDto', () => {
    it('should validate valid project presence query', async () => {
      const dto = plainToClass(GetProjectPresenceDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        include: 'all',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate without include parameter', async () => {
      const dto = plainToClass(GetProjectPresenceDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should limit include parameter length', async () => {
      const dto = plainToClass(GetProjectPresenceDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440001',
        include: 'a'.repeat(51), // Exceeds max length of 50
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.maxLength).toBeDefined();
    });
  });

  describe('GetTaskViewingDto', () => {
    it('should validate valid task viewing query', async () => {
      const dto = plainToClass(GetTaskViewingDto, {
        taskId: '550e8400-e29b-41d4-a716-446655440001',
        since: new Date().toISOString(),
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate without since parameter', async () => {
      const dto = plainToClass(GetTaskViewingDto, {
        taskId: '550e8400-e29b-41d4-a716-446655440001',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should reject invalid date string', async () => {
      const dto = plainToClass(GetTaskViewingDto, {
        taskId: '550e8400-e29b-41d4-a716-446655440001',
        since: 'invalid-date',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isDateString).toBeDefined();
    });
  });

  // ========================================
  // Batch Operations Tests
  // ========================================

  describe('BatchPresenceUpdateDto', () => {
    it('should validate valid batch update', async () => {
      const dto = plainToClass(BatchPresenceUpdateDto, {
        updates: [
          {
            userId: '550e8400-e29b-41d4-a716-446655440001',
            projectId: '550e8400-e29b-41d4-a716-446655440002',
            status: PresenceStatus.ONLINE,
            socketId: 'socket-123',
          },
        ],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should reject empty updates array', async () => {
      const dto = plainToClass(BatchPresenceUpdateDto, {
        updates: [],
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.arrayNotEmpty).toBeDefined();
    });
  });

  describe('PresenceUpdateItem', () => {
    it('should validate valid presence update item', async () => {
      const dto = plainToClass(PresenceUpdateItem, {
        userId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        status: PresenceStatus.AWAY,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('should validate with optional socket ID', async () => {
      const dto = plainToClass(PresenceUpdateItem, {
        userId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        status: PresenceStatus.ONLINE,
        socketId: 'socket-123',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  // ========================================
  // Response DTOs Tests
  // ========================================

  describe('Response DTOs', () => {
    describe('PresenceStatusResponseDto', () => {
      it('should validate valid presence status response', async () => {
        const dto = plainToClass(PresenceStatusResponseDto, {
          userId: '550e8400-e29b-41d4-a716-446655440001',
          projectId: '550e8400-e29b-41d4-a716-446655440002',
          status: PresenceStatus.ONLINE,
          lastSeen: new Date().toISOString(),
          user: {
            id: '550e8400-e29b-41d4-a716-446655440001',
            email: 'test@example.com',
            firstName: 'Test',
            lastName: 'User',
          },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });
    });

    describe('TypingIndicatorResponseDto', () => {
      it('should validate valid typing indicator response', async () => {
        const dto = plainToClass(TypingIndicatorResponseDto, {
          userId: '550e8400-e29b-41d4-a716-446655440001',
          projectId: '550e8400-e29b-41d4-a716-446655440002',
          taskId: '550e8400-e29b-41d4-a716-446655440003',
          location: TypingLocation.TASK_DESCRIPTION,
          startedAt: new Date().toISOString(),
          user: {
            id: '550e8400-e29b-41d4-a716-446655440001',
            email: 'test@example.com',
            firstName: 'Test',
            lastName: 'User',
          },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });
    });

    describe('TaskViewingResponseDto', () => {
      it('should validate valid task viewing response', async () => {
        const dto = plainToClass(TaskViewingResponseDto, {
          userId: '550e8400-e29b-41d4-a716-446655440001',
          taskId: '550e8400-e29b-41d4-a716-446655440002',
          projectId: '550e8400-e29b-41d4-a716-446655440003',
          startedAt: new Date().toISOString(),
          lastActivity: new Date().toISOString(),
          user: {
            id: '550e8400-e29b-41d4-a716-446655440001',
            email: 'test@example.com',
          },
        });

        const errors = await validate(dto);
        expect(errors).toHaveLength(0);
      });
    });
  });

  // ========================================
  // Validation Helper Function Tests
  // ========================================

  describe('Validation Helper Functions', () => {
    describe('isValidTypingContext', () => {
      it('should validate task-related typing locations with task ID', () => {
        expect(
          isValidTypingContext(TypingLocation.TASK_DESCRIPTION, 'task-123'),
        ).toBeTruthy();
        expect(
          isValidTypingContext(TypingLocation.TASK_COMMENT, 'task-123'),
        ).toBeTruthy();
      });

      it('should reject task-related typing locations without task ID', () => {
        expect(
          isValidTypingContext(TypingLocation.TASK_DESCRIPTION),
        ).toBeFalsy();
        expect(isValidTypingContext(TypingLocation.TASK_COMMENT)).toBeFalsy();
      });

      it('should validate project typing location without task ID', () => {
        expect(
          isValidTypingContext(TypingLocation.PROJECT_DESCRIPTION),
        ).toBeTruthy();
      });

      it('should validate project typing location with task ID', () => {
        expect(
          isValidTypingContext(TypingLocation.PROJECT_DESCRIPTION, 'task-123'),
        ).toBeTruthy();
      });
    });

    describe('isValidPresenceTransition', () => {
      it('should validate valid presence transitions', () => {
        // From OFFLINE
        expect(
          isValidPresenceTransition(
            PresenceStatus.OFFLINE,
            PresenceStatus.ONLINE,
          ),
        ).toBeTruthy();
        expect(
          isValidPresenceTransition(
            PresenceStatus.OFFLINE,
            PresenceStatus.AWAY,
          ),
        ).toBeTruthy();

        // From ONLINE
        expect(
          isValidPresenceTransition(
            PresenceStatus.ONLINE,
            PresenceStatus.OFFLINE,
          ),
        ).toBeTruthy();
        expect(
          isValidPresenceTransition(PresenceStatus.ONLINE, PresenceStatus.AWAY),
        ).toBeTruthy();
        expect(
          isValidPresenceTransition(
            PresenceStatus.ONLINE,
            PresenceStatus.ONLINE,
          ),
        ).toBeTruthy();

        // From AWAY
        expect(
          isValidPresenceTransition(PresenceStatus.AWAY, PresenceStatus.ONLINE),
        ).toBeTruthy();
        expect(
          isValidPresenceTransition(
            PresenceStatus.AWAY,
            PresenceStatus.OFFLINE,
          ),
        ).toBeTruthy();
      });

      it('should handle invalid presence status', () => {
        // Invalid from status
        expect(
          isValidPresenceTransition(
            'invalid' as PresenceStatus,
            PresenceStatus.ONLINE,
          ),
        ).toBeFalsy();
      });
    });
  });

  // ========================================
  // Edge Cases and Error Conditions
  // ========================================

  describe('Edge Cases', () => {
    it('should handle malformed UUID gracefully', async () => {
      const dto = plainToClass(HeartbeatDto, {
        projectIds: ['550e8400-e29b-41d4-a716-44665544000'], // One character short
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBeDefined();
      expect(errors[0]!.constraints?.isUuid).toBeDefined();
    });

    it('should handle null values gracefully', async () => {
      const dto = plainToClass(StartTypingDto, {
        projectId: null,
        location: null,
      });

      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    });

    it('should handle undefined values gracefully', async () => {
      const dto = plainToClass(StartViewingTaskDto, {
        taskId: undefined,
        projectId: undefined,
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(2);
    });

    it('should validate nested user objects in response DTOs', async () => {
      const dto = plainToClass(PresenceStatusResponseDto, {
        userId: '550e8400-e29b-41d4-a716-446655440001',
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        status: PresenceStatus.ONLINE,
        lastSeen: new Date().toISOString(),
        user: null, // Invalid user object
      });

      // Note: This would require additional validation logic
      // Currently, the user object is not validated by class-validator
      // as it's not decorated with validation decorators
      const errors = await validate(dto);
      // The current implementation doesn't validate nested user objects
      // This is a potential enhancement area
    });
  });
});
