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
import type { User } from '@prisma/client';

interface AuthResponse {
  accessToken: string;
}

interface AvatarUploadResponse {
  avatar_url: string;
  file_size: number;
  mime_type: string;
  message: string;
}

describe('Avatar Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let testHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test user data
  let testUser: User;
  let otherUser: User;
  let accessToken: string;
  let otherAccessToken: string;

  // Test file paths
  const testImagesDir = path.join(__dirname, '../../test/fixtures/files');
  const testJpegPath = path.join(testImagesDir, 'test-image.jpg');
  const testPngPath = path.join(testImagesDir, 'test-avatar.png');
  const testPdfPath = path.join(testImagesDir, 'test-document.pdf');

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

    // Create test image files if they don't exist
    await createTestFiles();
  });

  beforeEach(async () => {
    // Clean up existing test data
    await testHelper.cleanupTestData();

    // Create test users
    testUser = await testHelper.createTestUser({
      email: 'avatar-test@example.com',
      password: 'TestPassword123!',
    });

    otherUser = await testHelper.createTestUser({
      email: 'other-avatar-test@example.com',
      password: 'TestPassword123!',
    });

    // Get authentication tokens
    const authResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: testUser.email,
        password: 'TestPassword123!',
      });

    accessToken = authResponse.body.accessToken;

    const otherAuthResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: otherUser.email,
        password: 'TestPassword123!',
      });

    otherAccessToken = otherAuthResponse.body.accessToken;
  });

  afterAll(async () => {
    await testHelper.cleanupTestData();
    await app.close();
  });

  describe('POST /users/me/avatar', () => {
    it('should upload a valid JPEG avatar successfully', async () => {
      const response = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        avatar_url: expect.stringMatching(/^\/uploads\/avatars\/.+\.jpg$/),
        mime_type: 'image/jpeg',
        message: 'Avatar uploaded successfully',
        file_size: expect.any(Number),
      });

      // Verify user's avatar_url was updated in database
      const updatedUser = await prismaService.user.findUnique({
        where: { id: testUser.id },
      });
      expect(updatedUser?.avatar_url).toBe(response.body.avatar_url);
    });

    it('should upload a valid PNG avatar successfully', async () => {
      const response = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testPngPath);

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        avatar_url: expect.stringMatching(/^\/uploads\/avatars\/.+\.png$/),
        mime_type: 'image/png',
        message: 'Avatar uploaded successfully',
      });
    });

    it('should replace existing avatar when uploading new one', async () => {
      // Upload first avatar
      const firstResponse = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      expect(firstResponse.status).toBe(201);
      const firstAvatarUrl = firstResponse.body.avatar_url;

      // Upload second avatar
      const secondResponse = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testPngPath);

      expect(secondResponse.status).toBe(201);
      const secondAvatarUrl = secondResponse.body.avatar_url;

      // URLs should be different
      expect(secondAvatarUrl).not.toBe(firstAvatarUrl);

      // User should have the new avatar URL
      const updatedUser = await prismaService.user.findUnique({
        where: { id: testUser.id },
      });
      expect(updatedUser?.avatar_url).toBe(secondAvatarUrl);
    });

    it('should reject non-image files', async () => {
      const response = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testPdfPath);

      expect(response.status).toBe(400);
      expect(response.body.message).toContain(
        'Invalid file type. Allowed types: image/jpeg, image/png, image/gif, image/webp',
      );
    });

    it('should reject request without file', async () => {
      const response = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('No file provided');
    });

    it('should reject oversized files', async () => {
      // Create a large file (3MB) that exceeds the 2MB limit
      const largePath = path.join(testImagesDir, 'large-image.jpg');
      const largeBuffer = Buffer.alloc(3 * 1024 * 1024, 'a'); // 3MB of 'a'
      fs.writeFileSync(largePath, largeBuffer);

      try {
        const response = await request(app.getHttpServer())
          .post('/users/me/avatar')
          .set('Authorization', `Bearer ${accessToken}`)
          .attach('file', largePath);

        expect(response.status).toBe(400);
        expect(response.body.message).toContain('File size exceeds maximum of 2MB');
      } finally {
        // Clean up large file
        if (fs.existsSync(largePath)) {
          fs.unlinkSync(largePath);
        }
      }
    });

    it('should require authentication', async () => {
      const response = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .attach('file', testJpegPath);

      expect(response.status).toBe(401);
    });
  });

  describe('GET /users/:userId/avatar', () => {
    let avatarUrl: string;

    beforeEach(async () => {
      // Upload an avatar first
      const uploadResponse = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      avatarUrl = uploadResponse.body.avatar_url;
    });

    it('should retrieve user avatar successfully', async () => {
      const response = await request(app.getHttpServer())
        .get(`/users/${testUser.id}/avatar`);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toBe('image/jpeg');
      expect(response.headers['cache-control']).toBe('public, max-age=86400');
      expect(Buffer.isBuffer(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
    });

    it('should return 404 for user without avatar', async () => {
      const response = await request(app.getHttpServer())
        .get(`/users/${otherUser.id}/avatar`);

      expect(response.status).toBe(404);
      expect(response.body.message).toBe('Avatar not found');
    });

    it('should return 404 for non-existent user', async () => {
      const fakeUserId = '123e4567-e89b-12d3-a456-426614174000';
      
      const response = await request(app.getHttpServer())
        .get(`/users/${fakeUserId}/avatar`);

      expect(response.status).toBe(404);
    });

    it('should return 404 for invalid UUID', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/invalid-uuid/avatar');

      expect(response.status).toBe(400);
    });
  });

  describe('Avatar workflow', () => {
    it('should support complete avatar lifecycle', async () => {
      // 1. Initially no avatar
      let getUserResponse = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(getUserResponse.body.avatarUrl).toBeNull();

      // 2. Upload avatar
      const uploadResponse = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testJpegPath);

      expect(uploadResponse.status).toBe(201);
      const avatarUrl = uploadResponse.body.avatar_url;

      // 3. Verify user profile shows avatar URL
      getUserResponse = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(getUserResponse.body.avatarUrl).toBe(avatarUrl);

      // 4. Retrieve avatar
      const avatarResponse = await request(app.getHttpServer())
        .get(`/users/${testUser.id}/avatar`);

      expect(avatarResponse.status).toBe(200);
      expect(avatarResponse.headers['content-type']).toBe('image/jpeg');

      // 5. Replace with new avatar
      const newUploadResponse = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', testPngPath);

      expect(newUploadResponse.status).toBe(201);
      expect(newUploadResponse.body.avatar_url).not.toBe(avatarUrl);

      // 6. Verify new avatar is accessible
      const newAvatarResponse = await request(app.getHttpServer())
        .get(`/users/${testUser.id}/avatar`);

      expect(newAvatarResponse.status).toBe(200);
      expect(newAvatarResponse.headers['content-type']).toBe('image/png');
    });
  });
});

/**
 * Create test files if they don't exist
 */
async function createTestFiles(): Promise<void> {
  const testImagesDir = path.join(__dirname, '../../test/fixtures/files');
  
  // Ensure directory exists
  if (!fs.existsSync(testImagesDir)) {
    fs.mkdirSync(testImagesDir, { recursive: true });
  }

  const testJpegPath = path.join(testImagesDir, 'test-image.jpg');
  const testPngPath = path.join(testImagesDir, 'test-avatar.png');
  const testPdfPath = path.join(testImagesDir, 'test-document.pdf');

  // Create minimal JPEG file (1x1 pixel)
  if (!fs.existsSync(testJpegPath)) {
    const jpegHeader = Buffer.from([
      0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46,
      0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
      0xFF, 0xDB, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06,
      0x05, 0x08, 0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0A, 0x0C,
      0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12, 0x13, 0x0F,
      0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x20,
      0x24, 0x2E, 0x27, 0x20, 0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28,
      0x37, 0x29, 0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27,
      0x39, 0x3D, 0x38, 0x32, 0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF,
      0xD9
    ]);
    fs.writeFileSync(testJpegPath, jpegHeader);
  }

  // Create minimal PNG file (1x1 pixel)
  if (!fs.existsSync(testPngPath)) {
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00,
      0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01,
      0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90,
      0x77, 0x53, 0xDE, 0x00, 0x00, 0x00, 0x0C, 0x49, 0x44, 0x41,
      0x54, 0x08, 0x99, 0x01, 0x01, 0x00, 0x00, 0x00, 0xFF, 0xFF,
      0x00, 0x00, 0x00, 0x02, 0x00, 0x01, 0xE2, 0x21, 0xBC, 0x33,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42,
      0x60, 0x82
    ]);
    fs.writeFileSync(testPngPath, pngHeader);
  }

  // Create minimal PDF file
  if (!fs.existsSync(testPdfPath)) {
    const pdfContent = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>
endobj
xref
0 4
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
trailer
<< /Size 4 /Root 1 0 R >>
startxref
183
%%EOF`;
    fs.writeFileSync(testPdfPath, pdfContent);
  }
}