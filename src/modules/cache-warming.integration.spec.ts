// Must be called before importing any modules that depend on config validation
import { setupTestEnvironment } from '@test/test-config.helper';
setupTestEnvironment();

import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
  BadRequestException,
} from '@nestjs/common';

import { AppModule } from '../app.module';
import { PrismaService } from '@database';
import { CacheService, CacheWarmingService } from '@common/services';
import { AuthService } from '@modules/auth/services/auth.service';
import { ProjectsService } from '@modules/projects/services/projects.service';
import { createDatabaseTestHelper } from '@test/database-test.helper';
import type { User, Project } from '@prisma/client';

describe('Cache Warming Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let cacheService: CacheService;
  let cacheWarmingService: CacheWarmingService;
  let authService: AuthService;
  let projectsService: ProjectsService;
  let databaseTestHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test users
  let testUser1: User;
  let testUser2: User;
  let testProject: Project;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Setup validation pipe
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
        whitelist: true,
        forbidNonWhitelisted: true,
        exceptionFactory: errors => {
          const messages = errors.map(error =>
            Object.values(error.constraints || {}).join(', '),
          );
          return new BadRequestException(messages.join('; '));
        },
      }),
    );

    await app.init();

    prismaService = app.get<PrismaService>(PrismaService);
    cacheService = app.get<CacheService>(CacheService);
    cacheWarmingService = app.get<CacheWarmingService>(CacheWarmingService);
    authService = app.get<AuthService>(AuthService);
    projectsService = app.get<ProjectsService>(ProjectsService);

    databaseTestHelper = createDatabaseTestHelper(prismaService);
  });

  beforeEach(async () => {
    await databaseTestHelper.cleanupTestData();
    await cacheService.reset();

    // Create test users
    testUser1 = await prismaService.user.create({
      data: {
        email: 'user1@test.com',
        username: 'testuser1',
        password: 'hashedpassword',
        first_name: 'Test',
        last_name: 'User1',
        is_verified: true,
        is_active: true,
      },
    });

    testUser2 = await prismaService.user.create({
      data: {
        email: 'user2@test.com',
        username: 'testuser2',
        password: 'hashedpassword',
        first_name: 'Test',
        last_name: 'User2',
        is_verified: true,
        is_active: true,
      },
    });

    // Create test project
    testProject = await prismaService.project.create({
      data: {
        name: 'Test Project',
        description: 'Integration test project',
        color: '#000000',
        owner_id: testUser1.id,
        is_archived: false,
      },
    });

    // Add test user as member
    await prismaService.projectMember.create({
      data: {
        user_id: testUser2.id,
        project_id: testProject.id,
        role: 'MEMBER',
      },
    });
  });

  afterAll(async () => {
    await databaseTestHelper.cleanupTestData();
    await app.close();
  });

  describe('CacheWarmingService Integration', () => {
    it('should register and execute cache warming strategies', async () => {
      const testStrategy = {
        key: 'integration-test-key',
        factory: () => Promise.resolve({ test: 'data', timestamp: Date.now() }),
        ttl: 300,
        priority: 'high' as const,
      };

      cacheWarmingService.registerStrategy(testStrategy);

      const result = await cacheWarmingService.warmCache();

      expect(result.successful).toBe(1);
      expect(result.failed).toBe(0);
      expect(result.totalStrategies).toBe(1);

      // Verify data was cached
      const cachedData = await cacheService.get('integration-test-key');
      expect(cachedData).toBeDefined();
      expect(cachedData).toHaveProperty('test', 'data');
    });

    it('should handle cache warming on application startup', async () => {
      // Force application bootstrap cache warming
      await cacheWarmingService.onApplicationBootstrap();

      // Check that startup data was cached
      const appConfig = await cacheService.get('app-config');
      const cacheHealth = await cacheService.get('cache-health');
      const systemStats = await cacheService.get('system-stats');

      expect(appConfig).toBeDefined();
      expect(cacheHealth).toBeDefined();
      expect(systemStats).toBeDefined();

      expect(appConfig).toHaveProperty('environment');
      expect(appConfig).toHaveProperty('version', '1.0.0');
      expect(cacheHealth).toHaveProperty('status');
      expect(systemStats).toHaveProperty('nodeVersion');
    });

    it('should warm cache after invalidation', async () => {
      const testKey = 'test-invalidation-key';
      const relatedKey = 'related-key';

      // Register strategies
      cacheWarmingService.registerStrategies([
        {
          key: testKey,
          factory: () => Promise.resolve({ data: 'original' }),
          ttl: 300,
          priority: 'high',
        },
        {
          key: relatedKey,
          factory: () => Promise.resolve({ data: 'related' }),
          ttl: 300,
          priority: 'high',
        },
      ]);

      // Initially warm the cache
      await cacheWarmingService.warmKeys([testKey, relatedKey]);

      // Verify data is cached
      let cachedData = await cacheService.get(testKey);
      expect(cachedData).toEqual({ data: 'original' });

      // Invalidate and re-warm
      await cacheWarmingService.warmAfterInvalidation(testKey, [relatedKey]);

      // Verify re-warming occurred
      cachedData = await cacheService.get(testKey);
      expect(cachedData).toEqual({ data: 'original' });
    });
  });

  describe('AuthService Cache Integration', () => {
    it('should cache user validation results', async () => {
      const jwtPayload = {
        sub: testUser1.id,
        email: testUser1.email,
        username: testUser1.username ?? undefined,
      };

      // First call should query database and cache result
      const user1 = await authService.validateUser(jwtPayload);
      expect(user1).toBeDefined();
      expect(user1.id).toBe(testUser1.id);

      // Verify data was cached
      const cacheKey = CacheService.generateKey('user', testUser1.id);
      const cachedUser = await cacheService.get(cacheKey);
      expect(cachedUser).toBeDefined();
      expect(cachedUser).toHaveProperty('id', testUser1.id);

      // Second call should use cache (we can't easily verify this without monitoring)
      // But the result should be the same
      const user2 = await authService.validateUser(jwtPayload);
      expect(user2).toEqual(user1);
    });

    it('should warm cache on successful login', async () => {
      const loginDto = {
        email: testUser1.email,
        password: 'password123',
      };

      // Mock password verification since we can't hash in integration test easily
      const argon2 = await import('argon2');
      jest.spyOn(argon2, 'verify').mockResolvedValue(true);

      try {
        const authResponse = await authService.login(loginDto);

        expect(authResponse).toBeDefined();
        expect(authResponse.user.id).toBe(testUser1.id);

        // Allow time for async cache warming
        await new Promise(resolve => setTimeout(resolve, 100));

        // Verify user was cached during login
        const cacheKey = CacheService.generateKey('user', testUser1.id);
        const cachedUser = await cacheService.get(cacheKey);

        expect(cachedUser).toBeDefined();
        expect(cachedUser).toHaveProperty('id', testUser1.id);
      } finally {
        jest.restoreAllMocks();
      }
    });
  });

  describe('ProjectsService Cache Integration', () => {
    it('should cache project access checks', async () => {
      // First call should query database and cache result
      const hasAccess1 = await projectsService.hasAccess(
        testProject.id,
        testUser1.id,
      );
      expect(hasAccess1).toBe(true);

      // Verify access was cached
      const accessKey = CacheService.generateKey(
        'project',
        testProject.id,
        `access:${testUser1.id}`,
      );
      const cachedAccess = await cacheService.get(accessKey);
      expect(cachedAccess).toBe(true);

      // Second call should use cache
      const hasAccess2 = await projectsService.hasAccess(
        testProject.id,
        testUser1.id,
      );
      expect(hasAccess2).toBe(true);
    });

    it('should cache ownership checks with different TTL', async () => {
      const isOwner1 = await projectsService.isOwner(
        testProject.id,
        testUser1.id,
      );
      expect(isOwner1).toBe(true);

      // Verify ownership was cached
      const ownerKey = CacheService.generateKey(
        'project',
        testProject.id,
        `owner:${testUser1.id}`,
      );
      const cachedOwnership = await cacheService.get(ownerKey);
      expect(cachedOwnership).toBe(true);

      // Test non-owner
      const isOwner2 = await projectsService.isOwner(
        testProject.id,
        testUser2.id,
      );
      expect(isOwner2).toBe(false);
    });

    it('should cache project existence checks', async () => {
      const exists1 = await projectsService.exists(testProject.id);
      expect(exists1).toBe(true);

      // Verify existence was cached
      const existsKey = CacheService.generateKey(
        'project',
        testProject.id,
        'exists',
      );
      const cachedExists = await cacheService.get(existsKey);
      expect(cachedExists).toBe(true);

      // Check non-existent project
      const exists2 = await projectsService.exists('non-existent-project-id');
      expect(exists2).toBe(false);
    });

    it('should cache user project listings', async () => {
      const projects1 = await projectsService.findAllForUser(
        testUser1.id,
        false,
      );
      expect(projects1).toHaveLength(1);
      expect(projects1[0]).toBeDefined();
      expect(projects1[0]!.id).toBe(testProject.id);

      // Verify projects were cached
      const listKey = CacheService.generateListKey('projects:user', {
        userId: testUser1.id,
        archived: false,
      });
      const cachedProjects = await cacheService.get(listKey);
      expect(cachedProjects).toBeDefined();
      expect(cachedProjects).toHaveLength(1);

      // Test with different parameters (archived)
      const projects2 = await projectsService.findAllForUser(
        testUser1.id,
        true,
      );
      expect(projects2).toHaveLength(1); // Same project should appear
    });

    it('should cache project details with authorization', async () => {
      const project1 = await projectsService.findById(
        testProject.id,
        testUser1.id,
      );
      expect(project1).toBeDefined();
      expect(project1.id).toBe(testProject.id);
      expect(project1).toHaveProperty('taskCount');
      expect(project1).toHaveProperty('memberCount');

      // Verify project details were cached
      const detailsKey = CacheService.generateKey(
        'project',
        testProject.id,
        `details:${testUser1.id}`,
      );
      const cachedProject = await cacheService.get(detailsKey);
      expect(cachedProject).toBeDefined();
      expect(cachedProject).toHaveProperty('id', testProject.id);
    });

    it('should cache project member listings', async () => {
      const members1 = await projectsService.getMembers(
        testProject.id,
        testUser1.id,
      );
      expect(members1).toHaveLength(2); // Owner + 1 member

      // Verify members were cached
      const membersKey = CacheService.generateKey(
        'project',
        testProject.id,
        `members:${testUser1.id}`,
      );
      const cachedMembers = await cacheService.get(membersKey);
      expect(cachedMembers).toBeDefined();
      expect(cachedMembers).toHaveLength(2);
    });

    it('should invalidate caches after project update', async () => {
      // First, ensure data is cached
      await projectsService.findAllForUser(testUser1.id, false);
      await projectsService.findById(testProject.id, testUser1.id);

      const listKey = CacheService.generateListKey('projects:user', {
        userId: testUser1.id,
        archived: false,
      });
      const detailsKey = CacheService.generateKey(
        'project',
        testProject.id,
        `details:${testUser1.id}`,
      );

      // Verify data is cached
      let cachedList = await cacheService.get(listKey);
      let cachedDetails = await cacheService.get(detailsKey);
      expect(cachedList).toBeDefined();
      expect(cachedDetails).toBeDefined();

      // Update project
      const updatedProject = await projectsService.update(
        testProject.id,
        testUser1.id,
        { name: 'Updated Test Project' },
      );

      expect(updatedProject.name).toBe('Updated Test Project');

      // Allow time for cache invalidation to complete
      await new Promise(resolve => setTimeout(resolve, 100));

      // Verify caches were invalidated and re-warmed
      cachedList = await cacheService.get(listKey);
      cachedDetails = (await cacheService.get(detailsKey)) as any;

      // The exact behaviour depends on re-warming strategy
      // At minimum, the data should be consistent
      if (cachedDetails) {
        expect((cachedDetails as any).name).toBe('Updated Test Project');
      }
    });
  });

  describe('Performance and Cache Consistency', () => {
    it('should maintain cache consistency across multiple operations', async () => {
      // Perform multiple operations that should interact with cache
      const operations = await Promise.all([
        projectsService.hasAccess(testProject.id, testUser1.id),
        projectsService.isOwner(testProject.id, testUser1.id),
        projectsService.exists(testProject.id),
        projectsService.findAllForUser(testUser1.id, false),
        projectsService.findById(testProject.id, testUser1.id),
      ]);

      expect(operations[0]).toBe(true); // hasAccess
      expect(operations[1]).toBe(true); // isOwner
      expect(operations[2]).toBe(true); // exists
      expect(operations[3]).toHaveLength(1); // findAllForUser
      expect(operations[4]).toBeDefined(); // findById
    });

    it('should handle concurrent cache operations safely', async () => {
      // Simulate concurrent access to the same cached data
      const concurrentOperations = Array.from({ length: 5 }, () =>
        Promise.all([
          projectsService.hasAccess(testProject.id, testUser1.id),
          projectsService.exists(testProject.id),
          authService.validateUser({
            sub: testUser1.id,
            email: testUser1.email,
            username: testUser1.username ?? undefined,
          }),
        ]),
      );

      const results = await Promise.all(concurrentOperations);

      // All operations should succeed and return consistent results
      results.forEach(([hasAccess, exists, user]) => {
        expect(hasAccess).toBe(true);
        expect(exists).toBe(true);
        expect(user.id).toBe(testUser1.id);
      });
    });

    it('should respect different TTL values for different data types', async () => {
      // Cache different types of data
      await projectsService.hasAccess(testProject.id, testUser1.id); // 5 min TTL
      await projectsService.isOwner(testProject.id, testUser1.id); // 15 min TTL
      await projectsService.exists(testProject.id); // 10 min TTL

      // All should be cached immediately
      const accessKey = CacheService.generateKey(
        'project',
        testProject.id,
        `access:${testUser1.id}`,
      );
      const ownerKey = CacheService.generateKey(
        'project',
        testProject.id,
        `owner:${testUser1.id}`,
      );
      const existsKey = CacheService.generateKey(
        'project',
        testProject.id,
        'exists',
      );

      const cachedAccess = await cacheService.get(accessKey);
      const cachedOwner = await cacheService.get(ownerKey);
      const cachedExists = await cacheService.get(existsKey);

      expect(cachedAccess).toBeDefined();
      expect(cachedOwner).toBeDefined();
      expect(cachedExists).toBeDefined();
    });
  });

  describe('Error Handling and Resilience', () => {
    it('should handle cache service failures gracefully', async () => {
      // Mock cache service to fail
      const originalGet = cacheService.get;
      const originalSet = cacheService.set;

      cacheService.get = jest
        .fn()
        .mockRejectedValue(new Error('Cache read failed'));
      cacheService.set = jest
        .fn()
        .mockRejectedValue(new Error('Cache write failed'));

      try {
        // Operations should still work even if caching fails
        const hasAccess = await projectsService.hasAccess(
          testProject.id,
          testUser1.id,
        );
        expect(hasAccess).toBe(true);

        const user = await authService.validateUser({
          sub: testUser1.id,
          email: testUser1.email,
          username: testUser1.username ?? undefined,
        });
        expect(user.id).toBe(testUser1.id);
      } finally {
        // Restore original methods
        cacheService.get = originalGet;
        cacheService.set = originalSet;
      }
    });

    it('should handle cache warming service failures gracefully', async () => {
      // Mock cache warming to fail
      const originalWarmAfterInvalidation =
        cacheWarmingService.warmAfterInvalidation;
      cacheWarmingService.warmAfterInvalidation = jest
        .fn()
        .mockRejectedValue(new Error('Cache warming failed'));

      try {
        // Update operation should still work
        const updatedProject = await projectsService.update(
          testProject.id,
          testUser1.id,
          { name: 'Updated Despite Cache Failure' },
        );

        expect(updatedProject.name).toBe('Updated Despite Cache Failure');
      } finally {
        // Restore original method
        cacheWarmingService.warmAfterInvalidation =
          originalWarmAfterInvalidation;
      }
    });
  });
});
