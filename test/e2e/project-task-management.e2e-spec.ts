// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '../../src/test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

import request from 'supertest';
import {
  createE2ETestSetup,
  type E2ETestSetup,
  type E2ETestUser,
} from './helpers/e2e-test-setup';
import { UserJourneyHelpers } from './helpers/user-journey-helpers';
import { TaskStatus, Priority } from '@prisma/client';

/**
 * Project and Task Management E2E Tests
 *
 * Tests the complete workflow of project and task management including:
 * - Project creation and management
 * - Task CRUD operations
 * - Task filtering and search
 * - Task status transitions
 * - Task comments and attachments
 * - Task dependencies and subtasks
 * - Bulk operations
 *
 * This validates the integration between:
 * - Auth module (authentication)
 * - Projects module (project management)
 * - Tasks module (task operations)
 * - Query builder service (filtering)
 * - Activity logging (audit trail)
 */
describe('Project and Task Management E2E Tests', () => {
  let testSetup: E2ETestSetup;
  let journeyHelpers: UserJourneyHelpers;
  let testUser: E2ETestUser;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup();
    journeyHelpers = new UserJourneyHelpers(testSetup);

    // Create a verified user for all tests
    testUser = await testSetup.createAuthenticatedUser();
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    await testSetup.resetDatabase();
    // Recreate the test user after database reset
    testUser = await testSetup.createAuthenticatedUser();
  });

  describe('Complete Project and Task Management Journey', () => {
    it('should successfully complete the full project and task workflow', async () => {
      const { project, tasks } =
        await journeyHelpers.completeProjectTaskManagementJourney(testUser, {
          name: 'E2E Test Project',
          description: 'A comprehensive project for E2E testing',
        });

      // Verify project creation
      expect(project.id).toBeDefined();
      expect(project.name).toBe('E2E Test Project');
      expect(project.description).toBe(
        'A comprehensive project for E2E testing',
      );
      expect(project.owner.id).toBe(testUser.id);

      // Verify tasks creation
      expect(tasks).toHaveLength(3);
      expect(tasks[0].title).toBe('First Task');
      expect(tasks[0].priority).toBe(Priority.HIGH);
      expect(tasks[1].title).toBe('Second Task');
      expect(tasks[1].priority).toBe(Priority.MEDIUM);
      expect(tasks[2].title).toBe('Third Task');
      expect(tasks[2].priority).toBe(Priority.LOW);

      // Verify task status progression was tested
      const completedTasks = tasks.filter(
        task => task.status === TaskStatus.COMPLETED,
      );
      expect(completedTasks.length).toBeGreaterThan(0);

      // Verify project exists in database
      const dbProject = await testSetup.prisma.project.findUnique({
        where: { id: project.id },
        include: { tasks: true },
      });

      expect(dbProject).not.toBeNull();
      expect(dbProject!.tasks.length).toBe(3);
    });
  });

  describe('Project Management Operations', () => {
    it('should create projects with proper validation', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      // Test successful project creation
      const projectData = {
        name: 'Valid Project',
        description: 'A valid project description',
        color: '#ff5722',
      };

      const response = await request(httpServer)
        .post('/api/v1/projects')
        .set(authHeaders)
        .send(projectData)
        .expect(201);

      expect(response.body.name).toBe(projectData.name);
      expect(response.body.description).toBe(projectData.description);
      expect(response.body.color).toBe(projectData.color);
      expect(response.body.owner.id).toBe(testUser.id);
      expect(response.body.isArchived).toBe(false);

      // Test validation - empty name
      await request(httpServer)
        .post('/api/v1/projects')
        .set(authHeaders)
        .send({ name: '', description: 'Empty name' })
        .expect(400);

      // Test validation - name too long
      await request(httpServer)
        .post('/api/v1/projects')
        .set(authHeaders)
        .send({
          name: 'A'.repeat(300), // Assuming there's a length limit
          description: 'Too long name',
        })
        .expect(400);
    });

    it('should list user projects with proper filtering', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      // Create multiple projects for testing
      await testSetup.createTestProject(testUser, {
        name: 'Project Alpha',
      });
      await testSetup.createTestProject(testUser, {
        name: 'Project Beta',
      });
      const project3 = await testSetup.createTestProject(testUser, {
        name: 'Project Gamma',
      });

      // Archive one project
      await request(httpServer)
        .patch(`/api/v1/projects/${project3.id}`)
        .set(authHeaders)
        .send({ isArchived: true })
        .expect(200);

      // List all projects (should include archived)
      const allProjectsResponse = await request(httpServer)
        .get('/api/v1/projects')
        .query({ includeArchived: true })
        .set(authHeaders)
        .expect(200);

      expect(allProjectsResponse.body.projects.length).toBe(3);

      // List active projects only (default behaviour)
      const activeProjectsResponse = await request(httpServer)
        .get('/api/v1/projects')
        .set(authHeaders)
        .expect(200);

      expect(activeProjectsResponse.body.projects.length).toBe(2);

      // Verify project details
      const activeProjects = activeProjectsResponse.body.projects;
      const projectNames = activeProjects.map((p: any) => p.name);
      expect(projectNames).toContain('Project Alpha');
      expect(projectNames).toContain('Project Beta');
      expect(projectNames).not.toContain('Project Gamma');
    });

    it('should update and archive projects', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      const project = await testSetup.createTestProject(testUser, {
        name: 'Original Name',
      });

      // Update project details
      const updateData = {
        name: 'Updated Name',
        description: 'Updated description',
        color: '#2196f3',
      };

      const updateResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}`)
        .set(authHeaders)
        .send(updateData)
        .expect(200);

      expect(updateResponse.body.name).toBe(updateData.name);
      expect(updateResponse.body.description).toBe(updateData.description);
      expect(updateResponse.body.color).toBe(updateData.color);

      // Archive project
      const archiveResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}`)
        .set(authHeaders)
        .send({ isArchived: true })
        .expect(200);

      expect(archiveResponse.body.isArchived).toBe(true);

      // Unarchive project
      const unarchiveResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}`)
        .set(authHeaders)
        .send({ isArchived: false })
        .expect(200);

      expect(unarchiveResponse.body.isArchived).toBe(false);
    });

    it('should delete projects with cascade', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      const project = await testSetup.createTestProject(testUser);
      const task = await testSetup.createTestTask(project.id, testUser);

      // Verify project and task exist
      const dbProject = await testSetup.prisma.project.findUnique({
        where: { id: project.id },
        include: { tasks: true },
      });
      expect(dbProject).not.toBeNull();
      expect(dbProject!.tasks.length).toBe(1);

      // Delete project
      await request(httpServer)
        .delete(`/api/v1/projects/${project.id}`)
        .set(authHeaders)
        .expect(204);

      // Verify project and tasks are deleted
      const deletedProject = await testSetup.prisma.project.findUnique({
        where: { id: project.id },
      });
      expect(deletedProject).toBeNull();

      const dbTask = await testSetup.prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(dbTask).toBeNull();
    });
  });

  describe('Task Management Operations', () => {
    let project: any;

    beforeEach(async () => {
      project = await testSetup.createTestProject(testUser);
    });

    it('should create tasks with proper validation', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      // Test successful task creation
      const taskData = {
        title: 'New Task',
        description: 'A detailed task description',
        priority: Priority.HIGH,
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 1 week from now
      };

      const response = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(authHeaders)
        .send(taskData)
        .expect(201);

      expect(response.body.title).toBe(taskData.title);
      expect(response.body.description).toBe(taskData.description);
      expect(response.body.priority).toBe(taskData.priority);
      expect(response.body.status).toBe(TaskStatus.TODO);
      expect(response.body.creator.id).toBe(testUser.id);
      expect(response.body.dueDate).toBeDefined();

      // Test validation - missing title
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(authHeaders)
        .send({ description: 'No title provided' })
        .expect(400);

      // Test validation - invalid priority
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(authHeaders)
        .send({ title: 'Invalid Priority', priority: 'INVALID' })
        .expect(400);
    });

    it('should handle task status transitions', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      const task = await testSetup.createTestTask(project.id, testUser, {
        title: 'Status Transition Task',
      });

      // Verify initial status
      expect(task.status).toBe(TaskStatus.TODO);

      // Move to IN_PROGRESS
      const inProgressResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      expect(inProgressResponse.body.status).toBe(TaskStatus.IN_PROGRESS);

      // Move to IN_REVIEW
      const inReviewResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .send({ status: TaskStatus.IN_REVIEW })
        .expect(200);

      expect(inReviewResponse.body.status).toBe(TaskStatus.IN_REVIEW);

      // Move to COMPLETED
      const completedResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .send({ status: TaskStatus.COMPLETED })
        .expect(200);

      expect(completedResponse.body.status).toBe(TaskStatus.COMPLETED);
      expect(completedResponse.body.completedAt).toBeDefined();

      // Move back from COMPLETED to IN_PROGRESS (should be allowed)
      const backToProgressResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      expect(backToProgressResponse.body.status).toBe(TaskStatus.IN_PROGRESS);
      expect(backToProgressResponse.body.completedAt).toBeNull();
    });

    it('should handle task assignment and reassignment', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      // Create another user to assign tasks to
      const assigneeUser = await testSetup.createAuthenticatedUser(
        undefined,
        'assignee',
      );

      const task = await testSetup.createTestTask(project.id, testUser);

      // Verify task is initially unassigned
      expect(task.assignee_id).toBeNull();

      // Assign task to user
      const assignResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .send({ assigneeId: assigneeUser.id })
        .expect(200);

      expect(assignResponse.body.assignee.id).toBe(assigneeUser.id);

      // Reassign task to original user
      const reassignResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .send({ assigneeId: testUser.id })
        .expect(200);

      expect(reassignResponse.body.assignee.id).toBe(testUser.id);

      // Unassign task
      const unassignResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .send({ assigneeId: null })
        .expect(200);

      expect(unassignResponse.body.assignee).toBeNull();
    });

    it('should support task filtering and search', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      // Create tasks with different properties
      await Promise.all([
        testSetup.createTestTask(project.id, testUser, {
          title: 'High Priority Task',
          description: 'This is urgent work',
          priority: Priority.HIGH,
          status: TaskStatus.TODO,
        }),
        testSetup.createTestTask(project.id, testUser, {
          title: 'Medium Priority Task',
          description: 'Regular work item',
          priority: Priority.MEDIUM,
          status: TaskStatus.IN_PROGRESS,
        }),
        testSetup.createTestTask(project.id, testUser, {
          title: 'Low Priority Task',
          description: 'Nice to have feature',
          priority: Priority.LOW,
          status: TaskStatus.COMPLETED,
        }),
      ]);

      // Test filter by priority
      const highPriorityResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .query({ priority: [Priority.HIGH] })
        .set(authHeaders)
        .expect(200);

      expect(highPriorityResponse.body.tasks.length).toBe(1);
      expect(highPriorityResponse.body.tasks[0].title).toBe(
        'High Priority Task',
      );

      // Test filter by status
      const completedResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .query({ status: [TaskStatus.COMPLETED] })
        .set(authHeaders)
        .expect(200);

      expect(completedResponse.body.tasks.length).toBe(1);
      expect(completedResponse.body.tasks[0].title).toBe('Low Priority Task');

      // Test filter by multiple statuses
      const multiStatusResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .query({ status: [TaskStatus.TODO, TaskStatus.IN_PROGRESS] })
        .set(authHeaders)
        .expect(200);

      expect(multiStatusResponse.body.tasks.length).toBe(2);

      // Test text search
      const searchResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .query({ search: 'urgent' })
        .set(authHeaders)
        .expect(200);

      expect(searchResponse.body.tasks.length).toBe(1);
      expect(searchResponse.body.tasks[0].description).toContain('urgent');

      // Test combined filters
      const combinedResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .query({
          priority: [Priority.MEDIUM, Priority.HIGH],
          status: [TaskStatus.TODO, TaskStatus.IN_PROGRESS],
        })
        .set(authHeaders)
        .expect(200);

      expect(combinedResponse.body.tasks.length).toBe(2);
    });

    it('should handle task comments', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      const task = await testSetup.createTestTask(project.id, testUser);

      // Add comment to task
      const commentData = {
        content: 'This is a test comment on the task',
      };

      const commentResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(authHeaders)
        .send(commentData)
        .expect(201);

      expect(commentResponse.body.content).toBe(commentData.content);
      expect(commentResponse.body.user.id).toBe(testUser.id);
      expect(commentResponse.body.taskId).toBe(task.id);

      // Get task comments
      const commentsResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(authHeaders)
        .expect(200);

      expect(commentsResponse.body.comments.length).toBe(1);
      expect(commentsResponse.body.comments[0].content).toBe(
        commentData.content,
      );

      // Update comment
      const updateCommentResponse = await request(httpServer)
        .patch(
          `/api/v1/projects/${project.id}/tasks/${task.id}/comments/${commentResponse.body.id}`,
        )
        .set(authHeaders)
        .send({ content: 'Updated comment content' })
        .expect(200);

      expect(updateCommentResponse.body.content).toBe(
        'Updated comment content',
      );

      // Delete comment
      await request(httpServer)
        .delete(
          `/api/v1/projects/${project.id}/tasks/${task.id}/comments/${commentResponse.body.id}`,
        )
        .set(authHeaders)
        .expect(204);

      // Verify comment is deleted
      const finalCommentsResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(authHeaders)
        .expect(200);

      expect(finalCommentsResponse.body.comments.length).toBe(0);
    });

    it('should handle bulk task operations', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      // Create multiple tasks
      const tasks = await Promise.all([
        testSetup.createTestTask(project.id, testUser, { title: 'Task 1' }),
        testSetup.createTestTask(project.id, testUser, { title: 'Task 2' }),
        testSetup.createTestTask(project.id, testUser, { title: 'Task 3' }),
      ]);

      const taskIds = tasks.map(task => task.id);

      // Bulk update status
      const bulkUpdateResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/bulk`)
        .set(authHeaders)
        .send({
          taskIds,
          updates: { status: TaskStatus.IN_PROGRESS },
        })
        .expect(200);

      expect(bulkUpdateResponse.body.updatedCount).toBe(3);

      // Verify all tasks were updated
      for (const taskId of taskIds) {
        const taskResponse = await request(httpServer)
          .get(`/api/v1/projects/${project.id}/tasks/${taskId}`)
          .set(authHeaders)
          .expect(200);

        expect(taskResponse.body.status).toBe(TaskStatus.IN_PROGRESS);
      }

      // Bulk archive tasks
      const bulkArchiveResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/bulk`)
        .set(authHeaders)
        .send({
          taskIds,
          updates: { isArchived: true },
        })
        .expect(200);

      expect(bulkArchiveResponse.body.updatedCount).toBe(3);
    });

    it('should delete tasks properly', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      const task = await testSetup.createTestTask(project.id, testUser);

      // Delete task
      await request(httpServer)
        .delete(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .expect(204);

      // Verify task is deleted
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(authHeaders)
        .expect(404);
    });
  });

  describe('Activity Logging Integration', () => {
    it('should log activities for project and task operations', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const authHeaders = testSetup.getAuthHeaders(testUser);

      // Create project (should log PROJECT_CREATED activity)
      const projectResponse = await request(httpServer)
        .post('/api/v1/projects')
        .set(authHeaders)
        .send({
          name: 'Activity Test Project',
          description: 'Testing activity logging',
        })
        .expect(201);

      const projectId = projectResponse.body.id;

      // Create task (should log TASK_CREATED activity)
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set(authHeaders)
        .send({
          title: 'Activity Test Task',
          description: 'Testing task activity logging',
        })
        .expect(201);

      const taskId = taskResponse.body.id;

      // Update task status (should log TASK_UPDATED activity)
      await request(httpServer)
        .patch(`/api/v1/projects/${projectId}/tasks/${taskId}`)
        .set(authHeaders)
        .send({ status: TaskStatus.COMPLETED })
        .expect(200);

      // Check activities were logged
      const activities = await testSetup.prisma.activity.findMany({
        where: {
          OR: [{ project_id: projectId }, { task_id: taskId }],
        },
        orderBy: { created_at: 'asc' },
      });

      expect(activities.length).toBeGreaterThanOrEqual(3);

      const activityTypes = activities.map(activity => activity.type);
      expect(activityTypes).toContain('PROJECT_CREATED');
      expect(activityTypes).toContain('TASK_CREATED');
      expect(activityTypes).toContain('TASK_UPDATED');
    });
  });
});
