/**
 * API Client Bulk Operations Integration Tests
 *
 * Integration tests for the API client bulk operations functionality,
 * testing against the real API to ensure proper request/response handling.
 */

import { INestApplication } from '@nestjs/common';
import { createApiTestContext, ApiTestContext } from './api-testing.helper';
import type { Project, Task, User } from '@prisma/client';

describe('API Client Bulk Operations Integration', () => {
  let app: INestApplication;
  let apiTest: ApiTestContext;

  beforeAll(async () => {
    apiTest = await createApiTestContext();
    app = apiTest.app;
  });

  afterAll(async () => {
    await apiTest.testSetup.cleanup();
  });

  beforeEach(async () => {
    await apiTest.resetTestState();
  });

  describe('Bulk Update Operations', () => {
    let testProject: Project;
    let testTasks: Task[];
    let authenticatedUser: { user: User; accessToken: string };

    beforeEach(async () => {
      // Create authenticated user
      authenticatedUser = await apiTest.createAuthenticatedUser({
        email: 'bulktest@example.com',
        password: 'SecurePassword123!',
        first_name: 'Bulk',
        last_name: 'Tester',
      });

      // Create test project
      testProject = await apiTest.createTestProject({
        name: 'Bulk Operations Test Project',
        description: 'Project for testing bulk operations',
      });

      // Create test tasks
      testTasks = await Promise.all([
        apiTest.createTestTask(testProject.id, {
          title: 'Task 1 for Bulk Update',
          description: 'First task',
          status: 'TODO' as const,
          priority: 'MEDIUM' as const,
        }),
        apiTest.createTestTask(testProject.id, {
          title: 'Task 2 for Bulk Update',
          description: 'Second task',
          status: 'TODO' as const,
          priority: 'LOW' as const,
        }),
        apiTest.createTestTask(testProject.id, {
          title: 'Task 3 for Bulk Update',
          description: 'Third task',
          status: 'IN_PROGRESS' as const,
          priority: 'HIGH' as const,
        }),
      ]);
    });

    it('should bulk update multiple tasks successfully', async () => {
      const updates = [
        {
          taskId: testTasks[0]!.id,
          updateData: {
            status: 'IN_PROGRESS' as const,
            priority: 'HIGH' as const,
          },
        },
        {
          taskId: testTasks[1]!.id,
          updateData: {
            title: 'Updated Task 2 Title',
            status: 'COMPLETED' as const,
          },
        },
      ];

      const result = await apiTest.apiClient.tasks.bulkUpdate(
        testProject.id,
        updates,
      );

      expect(result).toMatchObject({
        totalProcessed: 2,
        successCount: 2,
        failureCount: 0,
      });

      expect(result.results).toHaveLength(2);
      expect(result.results.every(r => r.success)).toBe(true);

      // Verify the updates were actually applied
      const updatedTask1 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[0]!.id },
      });
      const updatedTask2 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[1]!.id },
      });

      expect(updatedTask1?.status).toBe('IN_PROGRESS');
      expect(updatedTask1?.priority).toBe('HIGH');
      expect(updatedTask2?.title).toBe('Updated Task 2 Title');
      expect(updatedTask2?.status).toBe('COMPLETED');
    });

    it('should handle partial success when some tasks fail to update', async () => {
      const updates = [
        {
          taskId: testTasks[0]!.id,
          updateData: {
            status: 'COMPLETED' as const,
          },
        },
        {
          taskId: '00000000-0000-0000-0000-000000000000', // Non-existent task
          updateData: {
            status: 'IN_PROGRESS' as const,
          },
        },
        {
          taskId: testTasks[1]!.id,
          updateData: {
            priority: 'URGENT' as const,
          },
        },
      ];

      const result = await apiTest.apiClient.tasks.bulkUpdate(
        testProject.id,
        updates,
      );

      expect(result).toMatchObject({
        totalProcessed: 3,
        successCount: 2,
        failureCount: 1,
      });

      // Find the failed result
      const failedResult = result.results.find(r => !r.success);
      expect(failedResult).toMatchObject({
        taskId: '00000000-0000-0000-0000-000000000000',
        success: false,
        error: expect.any(String),
      });

      // Verify successful updates were applied
      const updatedTask1 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[0]!.id },
      });
      const updatedTask2 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[1]!.id },
      });

      expect(updatedTask1?.status).toBe('COMPLETED');
      expect(updatedTask2?.priority).toBe('URGENT');
    });

    it('should handle validation errors gracefully', async () => {
      const updates = [
        {
          taskId: 'invalid-uuid-format',
          updateData: {
            status: 'COMPLETED' as const,
          },
        },
      ];

      await expect(
        apiTest.apiClient.tasks.bulkUpdate(testProject.id, updates),
      ).rejects.toThrow();
    });

    it('should enforce the 50-task limit', async () => {
      // Create updates for 51 tasks (exceeding the limit)
      const updates = Array.from({ length: 51 }, (_, i) => ({
        taskId: `550e8400-e29b-41d4-a716-44665544${String(i).padStart(4, '0')}`,
        updateData: { title: `Task ${i}` },
      }));

      await expect(
        apiTest.apiClient.tasks.bulkUpdate(testProject.id, updates),
      ).rejects.toThrow(/Maximum 50 tasks/);
    });
  });

  describe('Bulk Delete Operations', () => {
    let testProject: Project;
    let testTasks: Task[];
    let authenticatedUser: { user: User; accessToken: string };

    beforeEach(async () => {
      // Create authenticated user
      authenticatedUser = await apiTest.createAuthenticatedUser({
        email: 'bulkdelete@example.com',
        password: 'SecurePassword123!',
        first_name: 'Bulk',
        last_name: 'Deleter',
      });

      // Create test project
      testProject = await apiTest.createTestProject({
        name: 'Bulk Delete Test Project',
        description: 'Project for testing bulk delete operations',
      });

      // Create test tasks
      testTasks = await Promise.all([
        apiTest.createTestTask(testProject.id, {
          title: 'Task 1 for Bulk Delete',
          description: 'First task to delete',
        }),
        apiTest.createTestTask(testProject.id, {
          title: 'Task 2 for Bulk Delete',
          description: 'Second task to delete',
        }),
        apiTest.createTestTask(testProject.id, {
          title: 'Task 3 for Bulk Delete',
          description: 'Third task to delete',
        }),
      ]);
    });

    it('should bulk delete multiple tasks successfully', async () => {
      const taskIds = [testTasks[0]!.id, testTasks[1]!.id];

      const result = await apiTest.apiClient.tasks.bulkDelete(
        testProject.id,
        taskIds,
      );

      expect(result).toMatchObject({
        totalProcessed: 2,
        successCount: 2,
        failureCount: 0,
      });

      expect(result.results).toHaveLength(2);
      expect(result.results.every(r => r.success)).toBe(true);

      // Verify the tasks were actually deleted (should be archived)
      const deletedTask1 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[0]!.id },
      });
      const deletedTask2 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[1]!.id },
      });

      expect(deletedTask1?.is_archived).toBe(true);
      expect(deletedTask2?.is_archived).toBe(true);

      // Verify the third task remains untouched
      const remainingTask = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[2]!.id },
      });
      expect(remainingTask?.is_archived).toBe(false);
    });

    it('should handle partial success when some tasks fail to delete', async () => {
      const taskIds = [
        testTasks[0]!.id,
        '00000000-0000-0000-0000-000000000000', // Non-existent task
        testTasks[1]!.id,
      ];

      const result = await apiTest.apiClient.tasks.bulkDelete(
        testProject.id,
        taskIds,
      );

      expect(result).toMatchObject({
        totalProcessed: 3,
        successCount: 2,
        failureCount: 1,
      });

      // Find the failed result
      const failedResult = result.results.find(r => !r.success);
      expect(failedResult).toMatchObject({
        taskId: '00000000-0000-0000-0000-000000000000',
        success: false,
        error: expect.any(String),
      });

      // Verify successful deletions were applied
      const deletedTask1 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[0]!.id },
      });
      const deletedTask2 = await apiTest.testSetup.prisma.task.findUnique({
        where: { id: testTasks[1]!.id },
      });

      expect(deletedTask1?.is_archived).toBe(true);
      expect(deletedTask2?.is_archived).toBe(true);
    });

    it('should handle empty task IDs array', async () => {
      await expect(
        apiTest.apiClient.tasks.bulkDelete(testProject.id, []),
      ).rejects.toThrow();
    });
  });

  describe('Permission and Authorization', () => {
    let testProject: Project;
    let testTask: Task;
    let projectOwner: { user: User; accessToken: string };
    let unauthorizedUser: { user: User; accessToken: string };

    beforeEach(async () => {
      // Create project owner
      projectOwner = await apiTest.createAuthenticatedUser({
        email: 'owner@example.com',
        password: 'SecurePassword123!',
      });

      // Create unauthorised user
      unauthorizedUser = await apiTest.createAuthenticatedUser({
        email: 'unauthorized@example.com',
        password: 'SecurePassword123!',
      });

      // Create test project as owner
      testProject = await apiTest.createTestProject({
        name: 'Permission Test Project',
      });

      // Create test task
      testTask = await apiTest.createTestTask(testProject.id, {
        title: 'Permission Test Task',
      });
    });

    it('should deny bulk update access to unauthorized users', async () => {
      // Switch to unauthorised user
      await apiTest.authenticateExistingUser({
        email: 'unauthorized@example.com',
        password: 'SecurePassword123!',
      });

      const updates = [
        {
          taskId: testTask.id,
          updateData: { status: 'COMPLETED' as const },
        },
      ];

      await expect(
        apiTest.apiClient.tasks.bulkUpdate(testProject.id, updates),
      ).rejects.toThrow(/403|Forbidden|Access denied/);
    });

    it('should deny bulk delete access to unauthorized users', async () => {
      // Switch to unauthorised user
      await apiTest.authenticateExistingUser({
        email: 'unauthorized@example.com',
        password: 'SecurePassword123!',
      });

      await expect(
        apiTest.apiClient.tasks.bulkDelete(testProject.id, [testTask.id]),
      ).rejects.toThrow(/403|Forbidden|Access denied/);
    });
  });
});
