/* eslint-disable */
// Must be called before importing any modules that depend on config validation
import { setupTestEnvironment } from '@test/test-config.helper';
setupTestEnvironment();

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import * as path from 'path';
import * as fs from 'fs';

import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import { createDatabaseTestHelper } from '@test/database-test.helper';
import type { User, Project, Task, TaskAttachment } from '@prisma/client';

interface AuthResponse {
  accessToken: string;
}

interface TaskAttachmentResponse {
  id: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  formatted_file_size: string;
  file_extension: string;
  is_image: boolean;
  is_document: boolean;
  created_at: string;
  updated_at: string;
  user: {
    id: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
    full_name: string;
  };
  task: {
    id: string;
    title: string;
    project_id: string;
  };
}

interface AttachmentListResponse {
  attachments: TaskAttachmentResponse[];
  total: number;
  offset: number;
  limit: number;
  has_more: boolean;
}

interface AttachmentStatsResponse {
  totalCount: number;
  totalSize: number;
  formattedTotalSize: string;
  typeBreakdown: Array<{
    mimeType: string;
    count: number;
    size: number;
    formattedSize: string;
  }>;
}

describe('Task Attachments Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let testHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test user and project data
  let testUser: User;
  let otherUser: User;
  let testProject: Project;
  let otherProject: Project;
  let testTask: Task;
  let otherTask: Task;
  let accessToken: string;
  let otherAccessToken: string;

  // Test file paths
  const testImagesDir = path.join(__dirname, '../../test/fixtures/files');
  const testJpegPath = path.join(testImagesDir, 'test-image.jpg');
  const testPdfPath = path.join(testImagesDir, 'test-document.pdf');
  const testTextPath = path.join(testImagesDir, 'test-file.txt');

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Configure global pipes to match production setup
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);
    testHelper = createDatabaseTestHelper(prismaService);

    // Create test fixtures directory and files if they don't exist
    if (!fs.existsSync(testImagesDir)) {
      fs.mkdirSync(testImagesDir, { recursive: true });
    }

    // Create test JPEG file
    if (!fs.existsSync(testJpegPath)) {
      const jpegBuffer = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]), // JPEG header
        Buffer.alloc(100, 0x00), // Content
        Buffer.from([0xff, 0xd9]), // JPEG end marker
      ]);
      fs.writeFileSync(testJpegPath, jpegBuffer);
    }

    // Create test PDF file
    if (!fs.existsSync(testPdfPath)) {
      const pdfBuffer = Buffer.concat([
        Buffer.from('%PDF-1.4\n'),
        Buffer.from('1 0 obj\n<< /Type /Catalog >>\nendobj\n'),
        Buffer.from('%%EOF'),
      ]);
      fs.writeFileSync(testPdfPath, pdfBuffer);
    }

    // Create test text file
    if (!fs.existsSync(testTextPath)) {
      fs.writeFileSync(testTextPath, 'This is a test text file for integration tests.');
    }
  });

  beforeEach(async () => {
    // Clean up existing test data
    await testHelper.cleanupTestData();

    // Clean up task attachments specifically (not included in helper yet)
    await prismaService.taskAttachment.deleteMany({});

    // Add small delay to ensure database transactions are committed
    await new Promise(resolve => setTimeout(resolve, 50));

    // Create test users
    testUser = await testHelper.createTestUser({
      email: 'attachment-test@example.com',
      username: 'attachmenttest',
      firstName: 'Attachment',
      lastName: 'Tester',
    });

    otherUser = await testHelper.createTestUser({
      email: 'other-attachment-test@example.com',
      username: 'otherattachmenttest',
      firstName: 'Other',
      lastName: 'User',
    });

    // Create test projects
    testProject = await testHelper.createTestProject(testUser.id, {
      name: 'Attachment Test Project',
    });

    otherProject = await testHelper.createTestProject(otherUser.id, {
      name: 'Other Attachment Test Project',
    });

    // Create test tasks directly with Prisma
    testTask = await prismaService.task.create({
      data: {
        title: 'Test Task with Attachments',
        description: 'A test task for attachment testing',
        status: 'TODO',
        priority: 'MEDIUM',
        position: 1,
        project_id: testProject.id,
        assignee_id: testUser.id,
        creator_id: testUser.id,
      },
    });

    otherTask = await prismaService.task.create({
      data: {
        title: 'Other Test Task',
        description: 'Another test task',
        status: 'TODO',
        priority: 'MEDIUM',
        position: 1,
        project_id: otherProject.id,
        assignee_id: otherUser.id,
        creator_id: otherUser.id,
      },
    });

    // Authenticate users
    const authResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: testUser.email,
        password: 'password123',
      })
      .expect(200);

    accessToken = (authResponse.body as AuthResponse).accessToken;

    const otherAuthResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: otherUser.email,
        password: 'password123',
      })
      .expect(200);

    otherAccessToken = (otherAuthResponse.body as AuthResponse).accessToken;
  });

  afterAll(async () => {
    // Clean up test files
    [testJpegPath, testPdfPath, testTextPath].forEach(filePath => {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    });

    if (fs.existsSync(testImagesDir)) {
      fs.rmdirSync(testImagesDir, { recursive: true });
    }

    await testHelper.cleanupTestData();
    await app.close();
  });

  describe('POST /tasks/:id/attachments', () => {
    it('should successfully upload a JPEG file', async () => {
      const response = await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath)
        .expect(201);

      const attachment: TaskAttachmentResponse = response.body;

      expect(attachment.id).toBeDefined();
      expect(attachment.original_filename).toBe('test-image.jpg');
      expect(attachment.mime_type).toBe('image/jpeg');
      expect(attachment.file_size).toBeGreaterThan(0);
      expect(attachment.formatted_file_size).toMatch(/^\d+\.\d{2} (B|KB|MB|GB)$/);
      expect(attachment.file_extension).toBe('.jpg');
      expect(attachment.is_image).toBe(true);
      expect(attachment.is_document).toBe(false);
      expect(attachment.user.id).toBe(testUser.id);
      expect(attachment.user.full_name).toBe('Attachment Tester');
      expect(attachment.task.id).toBe(testTask.id);
      expect(attachment.task.title).toBe('Test Task with Attachments');
    });

    it('should successfully upload a PDF file', async () => {
      const response = await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testPdfPath)
        .expect(201);

      const attachment: TaskAttachmentResponse = response.body;

      expect(attachment.original_filename).toBe('test-document.pdf');
      expect(attachment.mime_type).toBe('application/pdf');
      expect(attachment.file_extension).toBe('.pdf');
      expect(attachment.is_image).toBe(false);
      expect(attachment.is_document).toBe(true);
    });

    it('should successfully upload a text file', async () => {
      const response = await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testTextPath)
        .expect(201);

      const attachment: TaskAttachmentResponse = response.body;

      expect(attachment.original_filename).toBe('test-file.txt');
      expect(attachment.mime_type).toBe('text/plain');
      expect(attachment.file_extension).toBe('.txt');
      expect(attachment.is_image).toBe(false);
      expect(attachment.is_document).toBe(true);
    });

    it('should reject upload to non-existent task', async () => {
      await request(app.getHttpServer())
        .post('/tasks/non-existent-task-id/attachments')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath)
        .expect(404);
    });

    it('should reject upload to task without access', async () => {
      await request(app.getHttpServer())
        .post(`/tasks/${otherTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath)
        .expect(403);
    });

    it('should reject upload without authentication', async () => {
      await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .attach('file', testJpegPath)
        .expect(401);
    });

    it('should reject upload without file', async () => {
      await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);
    });

    it('should reject upload of disallowed file type', async () => {
      // Create a temporary executable file
      const execPath = path.join(testImagesDir, 'malicious.exe');
      fs.writeFileSync(execPath, 'fake executable content');

      try {
        await request(app.getHttpServer())
          .post(`/tasks/${testTask.id}/attachments`)
          .set('Authorization', `Bearer ${accessToken}`)
          .attach('file', execPath)
          .expect(400);
      } finally {
        if (fs.existsSync(execPath)) {
          fs.unlinkSync(execPath);
        }
      }
    });
  });

  describe('GET /tasks/:id/attachments', () => {
    let attachment1: TaskAttachment;
    let attachment2: TaskAttachment;

    beforeEach(async () => {
      // Upload test attachments
      const response1 = await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      const response2 = await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testPdfPath);

      attachment1 = response1.body;
      attachment2 = response2.body;
    });

    it('should successfully list task attachments', async () => {
      const response = await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const attachmentList: AttachmentListResponse = response.body;

      expect(attachmentList.attachments).toHaveLength(2);
      expect(attachmentList.total).toBe(2);
      expect(attachmentList.offset).toBe(0);
      expect(attachmentList.limit).toBe(50);
      expect(attachmentList.has_more).toBe(false);

      // Check that attachments are sorted by creation date (newest first)
      expect(attachmentList.attachments[0]).toBeDefined();
      expect(attachmentList.attachments[1]).toBeDefined();
      expect(new Date(attachmentList.attachments[0]!.created_at).getTime()).toBeGreaterThanOrEqual(
        new Date(attachmentList.attachments[1]!.created_at).getTime()
      );
    });

    it('should support filtering by MIME type', async () => {
      const response = await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments`)
        .query({ mimeType: 'image/jpeg' })
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const attachmentList: AttachmentListResponse = response.body;

      expect(attachmentList.attachments).toHaveLength(1);
      expect(attachmentList.attachments[0]).toBeDefined();
      expect(attachmentList.attachments[0]!.mime_type).toBe('image/jpeg');
    });

    it('should support pagination', async () => {
      const response = await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments`)
        .query({ limit: 1, offset: 0 })
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const attachmentList: AttachmentListResponse = response.body;

      expect(attachmentList.attachments).toHaveLength(1);
      expect(attachmentList.total).toBe(2);
      expect(attachmentList.has_more).toBe(true);
    });

    it('should reject access to attachments of task without permission', async () => {
      await request(app.getHttpServer())
        .get(`/tasks/${otherTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
    });
  });

  describe('GET /tasks/:id/attachments/:attachmentId', () => {
    let attachment: TaskAttachment;

    beforeEach(async () => {
      const response = await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      attachment = response.body;
    });

    it('should successfully download attachment', async () => {
      const response = await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments/${attachment.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.headers['content-type']).toBe('image/jpeg');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain('test-image.jpg');
      expect(Buffer.isBuffer(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
    });

    it('should reject download of non-existent attachment', async () => {
      await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments/non-existent-attachment-id`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should reject download without access to task', async () => {
      await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments/${attachment.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });
  });

  describe('DELETE /tasks/:id/attachments/:attachmentId', () => {
    let attachment: TaskAttachment;

    beforeEach(async () => {
      const response = await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      attachment = response.body;
    });

    it('should successfully delete own attachment', async () => {
      await request(app.getHttpServer())
        .delete(`/tasks/${testTask.id}/attachments/${attachment.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      // Verify attachment is deleted
      await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments/${attachment.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should reject deletion of non-existent attachment', async () => {
      await request(app.getHttpServer())
        .delete(`/tasks/${testTask.id}/attachments/non-existent-attachment-id`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should reject deletion without sufficient permissions', async () => {
      // Add other user as project member but not admin
      await prismaService.projectMember.create({
        data: {
          project_id: testProject.id,
          user_id: otherUser.id,
          role: 'MEMBER',
        },
      });

      await request(app.getHttpServer())
        .delete(`/tasks/${testTask.id}/attachments/${attachment.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });

    it('should allow project admin to delete any attachment', async () => {
      // Add other user as project admin
      await prismaService.projectMember.create({
        data: {
          project_id: testProject.id,
          user_id: otherUser.id,
          role: 'ADMIN',
        },
      });

      await request(app.getHttpServer())
        .delete(`/tasks/${testTask.id}/attachments/${attachment.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(200);
    });
  });

  describe('GET /tasks/:id/attachments/stats', () => {
    beforeEach(async () => {
      // Upload different types of attachments
      await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testPdfPath);

      await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testTextPath);
    });

    it('should successfully get attachment statistics', async () => {
      const response = await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments/stats`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const stats: AttachmentStatsResponse = response.body;

      expect(stats.totalCount).toBe(3);
      expect(stats.totalSize).toBeGreaterThan(0);
      expect(stats.formattedTotalSize).toMatch(/^\d+\.\d{2} (B|KB|MB|GB)$/);
      expect(stats.typeBreakdown).toHaveLength(3);

      // Check that all MIME types are represented
      const mimeTypes = stats.typeBreakdown.map(breakdown => breakdown.mimeType);
      expect(mimeTypes).toContain('image/jpeg');
      expect(mimeTypes).toContain('application/pdf');
      expect(mimeTypes).toContain('text/plain');

      // Verify breakdown structure
      stats.typeBreakdown.forEach(breakdown => {
        expect(breakdown.count).toBe(1);
        expect(breakdown.size).toBeGreaterThan(0);
        expect(breakdown.formattedSize).toMatch(/^\d+\.\d{2} (B|KB|MB|GB)$/);
      });
    });

    it('should return empty stats for task with no attachments', async () => {
      const response = await request(app.getHttpServer())
        .get(`/tasks/${otherTask.id}/attachments/stats`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(200);

      const stats: AttachmentStatsResponse = response.body;

      expect(stats.totalCount).toBe(0);
      expect(stats.totalSize).toBe(0);
      expect(stats.formattedTotalSize).toBe('0.00 B');
      expect(stats.typeBreakdown).toHaveLength(0);
    });

    it('should reject access to stats without task permission', async () => {
      await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}/attachments/stats`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });
  });

  describe('File validation and security', () => {
    it('should reject files that are too large', async () => {
      // Create a large file (6MB)
      const largePath = path.join(testImagesDir, 'large-file.txt');
      const largeContent = 'A'.repeat(6 * 1024 * 1024);
      fs.writeFileSync(largePath, largeContent);

      try {
        await request(app.getHttpServer())
          .post(`/tasks/${testTask.id}/attachments`)
          .set('Authorization', `Bearer ${accessToken}`)
          .attach('file', largePath)
          .expect(400);
      } finally {
        if (fs.existsSync(largePath)) {
          fs.unlinkSync(largePath);
        }
      }
    });

    it('should reject files with dangerous extensions', async () => {
      const dangerousExtensions = ['.exe', '.bat', '.cmd', '.scr', '.vbs', '.jar'];

      for (const ext of dangerousExtensions) {
        const dangerousPath = path.join(testImagesDir, `malicious${ext}`);
        fs.writeFileSync(dangerousPath, 'malicious content');

        try {
          await request(app.getHttpServer())
            .post(`/tasks/${testTask.id}/attachments`)
            .set('Authorization', `Bearer ${accessToken}`)
            .attach('file', dangerousPath)
            .expect(400);
        } finally {
          if (fs.existsSync(dangerousPath)) {
            fs.unlinkSync(dangerousPath);
          }
        }
      }
    });

    it('should sanitise file names', async () => {
      const maliciousPath = path.join(testImagesDir, '../../../malicious.txt');
      fs.writeFileSync(maliciousPath, 'content');

      try {
        const response = await request(app.getHttpServer())
          .post(`/tasks/${testTask.id}/attachments`)
          .set('Authorization', `Bearer ${accessToken}`)
          .attach('file', maliciousPath)
          .expect(201);

        const attachment: TaskAttachmentResponse = response.body;
        expect(attachment.original_filename).not.toContain('../');
        expect(attachment.original_filename).toBe('malicious.txt');
      } finally {
        if (fs.existsSync(maliciousPath)) {
          fs.unlinkSync(maliciousPath);
        }
      }
    });
  });

  describe('Attachment limits', () => {
    it('should enforce maximum attachments per task limit', async () => {
      // Get current limit from config (assuming it's 10 from our config)
      const maxAttachments = 10;

      // Upload files up to the limit
      for (let i = 0; i < maxAttachments; i++) {
        await request(app.getHttpServer())
          .post(`/tasks/${testTask.id}/attachments`)
          .set('Authorization', `Bearer ${accessToken}`)
          .attach('file', testTextPath)
          .expect(201);
      }

      // Try to upload one more - should fail
      await request(app.getHttpServer())
        .post(`/tasks/${testTask.id}/attachments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testTextPath)
        .expect(400);
    });
  });
});