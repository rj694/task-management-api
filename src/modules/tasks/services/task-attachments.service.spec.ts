import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { TaskAttachmentsService } from './task-attachments.service';
import { ServiceTestingHelper } from '@test/service-testing.helper';
import type {
  CreateAttachmentData,
  AttachmentFilterOptions,
} from './task-attachments.service';
import type {
  FileUploadMetadata,
  FileValidationResult,
  FileStorageResult,
  FileRetrievalResult,
  FileValidationService,
  FileUploadService,
} from '@common/services';
import type { TaskAttachment, Task, Project, User } from '@prisma/client';
import type { ActivityLoggingService } from '@common/services';
import type {
  WebSocketEventService,
  TypedWebSocketEmitterService,
} from '../../notifications';

describe('TaskAttachmentsService', () => {
  let service: TaskAttachmentsService;
  let mocks: {
    prisma: {
      task: {
        findUnique: jest.MockedFunction<() => Promise<Task | null>>;
        findMany: jest.MockedFunction<() => Promise<Task[]>>;
        create: jest.MockedFunction<() => Promise<Task>>;
        update: jest.MockedFunction<() => Promise<Task>>;
        delete: jest.MockedFunction<() => Promise<Task>>;
        count: jest.MockedFunction<() => Promise<number>>;
      };
      taskAttachment: {
        findUnique: jest.MockedFunction<() => Promise<TaskAttachment | null>>;
        findMany: jest.MockedFunction<() => Promise<TaskAttachment[]>>;
        create: jest.MockedFunction<() => Promise<TaskAttachment>>;
        update: jest.MockedFunction<() => Promise<TaskAttachment>>;
        delete: jest.MockedFunction<() => Promise<TaskAttachment>>;
        count: jest.MockedFunction<() => Promise<number>>;
      };
      project: {
        findUnique: jest.MockedFunction<() => Promise<Project | null>>;
        findMany: jest.MockedFunction<() => Promise<Project[]>>;
        create: jest.MockedFunction<() => Promise<Project>>;
        update: jest.MockedFunction<() => Promise<Project>>;
        delete: jest.MockedFunction<() => Promise<Project>>;
        count: jest.MockedFunction<() => Promise<number>>;
      };
      projectMember: {
        findUnique: jest.MockedFunction<() => Promise<any | null>>;
        findMany: jest.MockedFunction<() => Promise<any[]>>;
        create: jest.MockedFunction<() => Promise<any>>;
        update: jest.MockedFunction<() => Promise<any>>;
        delete: jest.MockedFunction<() => Promise<any>>;
        count: jest.MockedFunction<() => Promise<number>>;
      };
      [key: string]: unknown;
    };
    activityLogging: jest.Mocked<ActivityLoggingService>;
    fileValidation: jest.Mocked<FileValidationService>;
    fileUpload: jest.Mocked<FileUploadService>;
    webSocketEvent: jest.Mocked<WebSocketEventService>;
    typedWebSocketEmitter: jest.Mocked<TypedWebSocketEmitterService>;
  };

  // Test data
  const mockUser: User = {
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed-password',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockProject: Project = {
    id: 'project-id-123',
    name: 'Test Project',
    description: 'Test project description',
    owner_id: mockUser.id,
    color: '#FF0000',
    is_archived: false,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
  };

  const mockTask: Task & { project_id: string } = {
    id: 'task-id-123',
    title: 'Test Task',
    description: 'Test task description',
    status: 'TODO' as const,
    priority: 'MEDIUM' as const,
    position: 1,
    due_date: null,
    assignee_id: mockUser.id,
    project_id: mockProject.id,
    parent_id: null,
    creator_id: mockUser.id,
    is_archived: false,
    completed_at: null,
    recurring_pattern_id: null,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
  };

  const mockTaskAttachment: TaskAttachment = {
    id: 'attachment-id-123',
    original_filename: 'photo.jpg',
    stored_filename: 'uuid-123_photo.jpg',
    mime_type: 'image/jpeg',
    file_size: 1024,
    upload_path: '2023/01/15/uuid-123_photo.jpg',
    task_id: mockTask.id,
    user_id: mockUser.id,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-02'),
  };

  const mockTaskWithProject = {
    ...mockTask,
    project: {
      id: mockProject.id,
      owner_id: mockProject.owner_id,
      members: [{ role: 'MEMBER' as const }],
    },
  };

  const mockTaskAttachmentWithIncludes = {
    ...mockTaskAttachment,
    task: {
      id: mockTask.id,
      title: mockTask.title,
      project_id: mockTask.project_id,
    },
    user: {
      id: mockUser.id,
      username: mockUser.username,
      firstName: mockUser.first_name,
      lastName: mockUser.last_name,
    },
  };

  const createMockFile = (
    overrides: Partial<FileUploadMetadata> = {},
  ): FileUploadMetadata => ({
    originalname: 'photo.jpg',
    mimetype: 'image/jpeg',
    size: 1024,
    buffer: Buffer.from('test file content'),
    ...overrides,
  });

  const createMockValidationResult = (
    overrides: Partial<FileValidationResult> = {},
  ): FileValidationResult => ({
    isValid: true,
    errors: [],
    mimeType: 'image/jpeg',
    fileSize: 1024,
    originalName: 'photo.jpg',
    sanitizedName: 'photo.jpg',
    fileExtension: '.jpg',
    checksum: 'mock-checksum-123',
    ...overrides,
  });

  const createMockStorageResult = (
    overrides: Partial<FileStorageResult> = {},
  ): FileStorageResult => ({
    success: true,
    storedFilename: 'uuid-123_photo.jpg',
    uploadPath: '2023/01/15/uuid-123_photo.jpg',
    fullPath: '/uploads/2023/01/15/uuid-123_photo.jpg',
    fileSize: 1024,
    checksum: 'mock-checksum-123',
    ...overrides,
  });

  beforeEach(async () => {
    const testSetup = await ServiceTestingHelper.createTestingModule(
      TaskAttachmentsService,
    );

    ({ service, mocks } = testSetup as any);
  });

  afterEach(() => {
    ServiceTestingHelper.cleanup();
  });

  describe('createAttachment', () => {
    const createAttachmentData: CreateAttachmentData = {
      taskId: mockTask.id,
      userId: mockUser.id,
      file: createMockFile(),
    };

    it('should successfully create an attachment', async () => {
      // Arrange
      const mockValidation = createMockValidationResult();
      const mockStorage = createMockStorageResult();

      mocks.prisma.task.findUnique.mockResolvedValue(mockTaskWithProject);
      mocks.prisma.taskAttachment.count.mockResolvedValue(5); // Under limit
      mocks.fileValidation.validateFile.mockResolvedValue(mockValidation);
      mocks.fileUpload.storeFile.mockResolvedValue(mockStorage);
      mocks.fileUpload.getUploadInfo.mockReturnValue({
        basePath: '/uploads',
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg'],
        maxFilesPerTask: 10,
      });
      mocks.prisma.taskAttachment.create.mockResolvedValue(
        mockTaskAttachmentWithIncludes,
      );

      // Act
      const result = await service.createAttachment(createAttachmentData);

      // Assert
      expect(result).toEqual(mockTaskAttachmentWithIncludes);
      expect(mocks.prisma.task.findUnique).toHaveBeenCalledWith({
        where: { id: mockTask.id },
        select: expect.objectContaining({
          id: true,
          title: true,
          project_id: true,
          project: expect.any(Object) as object,
        }) as object,
      });
      const { validateFile } = mocks.fileValidation;
      const { storeFile } = mocks.fileUpload;
      expect(validateFile).toHaveBeenCalledWith(createAttachmentData.file);
      expect(storeFile).toHaveBeenCalledWith(
        createAttachmentData.file,
        mockValidation,
      );
      expect(mocks.prisma.taskAttachment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            task_id: mockTask.id,
            user_id: mockUser.id,
            original_filename: mockValidation.originalName,
            stored_filename: mockStorage.storedFilename,
          }) as object,
        }) as object,
      );
      const { logActivity } = mocks.activityLogging;
      const { emitTaskAttachmentAdded } = mocks.typedWebSocketEmitter;
      expect(logActivity).toHaveBeenCalled();
      expect(emitTaskAttachmentAdded).toHaveBeenCalled();
    });

    it('should throw NotFoundException when task does not exist', async () => {
      // Arrange
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow(NotFoundException);
      expect(mocks.fileValidation.validateFile).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException when user has no access to task', async () => {
      // Arrange
      const taskWithoutAccess = {
        ...mockTaskWithProject,
        project: {
          ...mockTaskWithProject.project,
          owner_id: 'other-user-id',
          members: [], // User is not a member
        },
      };
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        taskWithoutAccess,
      );

      // Act & Assert
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException when attachment limit is reached', async () => {
      // Arrange
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(10); // At limit
      mocks.fileUpload.getUploadInfo.mockReturnValue({
        basePath: '/uploads',
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg'],
        maxFilesPerTask: 10,
      });

      // Act & Assert
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow('Maximum number of attachments (10) reached');
    });

    it('should throw BadRequestException when file validation fails', async () => {
      // Arrange
      const invalidValidation = createMockValidationResult({
        isValid: false,
        errors: ['File too large', 'Invalid format'],
      });

      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(5);
      mocks.fileValidation.validateFile.mockResolvedValue(invalidValidation);
      mocks.fileUpload.getUploadInfo.mockReturnValue({
        basePath: '/uploads',
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg'],
        maxFilesPerTask: 10,
      });

      // Act & Assert
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow(
        'File validation failed: File too large, Invalid format',
      );
    });

    it('should throw BadRequestException when file storage fails', async () => {
      // Arrange
      const failedStorage = createMockStorageResult({
        success: false,
        error: 'Disk full',
      });

      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(5);
      mocks.fileValidation.validateFile.mockResolvedValue(
        createMockValidationResult(),
      );
      mocks.fileUpload.storeFile.mockResolvedValue(failedStorage);
      mocks.fileUpload.getUploadInfo.mockReturnValue({
        basePath: '/uploads',
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg'],
        maxFilesPerTask: 10,
      });

      // Act & Assert
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow('File storage failed: Disk full');
    });

    it('should clean up stored file when database operation fails', async () => {
      // Arrange
      const mockValidation = createMockValidationResult();
      const mockStorage = createMockStorageResult();

      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(5);
      mocks.fileValidation.validateFile.mockResolvedValue(mockValidation);
      mocks.fileUpload.storeFile.mockResolvedValue(mockStorage);
      mocks.fileUpload.getUploadInfo.mockReturnValue({
        basePath: '/uploads',
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: ['image/jpeg'],
        maxFilesPerTask: 10,
      });
      (mocks.prisma.taskAttachment.create as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );
      mocks.fileUpload.deleteFile.mockResolvedValue(true);

      // Act & Assert
      await expect(
        service.createAttachment(createAttachmentData),
      ).rejects.toThrow(BadRequestException);
      expect(mocks.fileUpload.deleteFile).toHaveBeenCalledWith(
        mockStorage.uploadPath,
      );
    });
  });

  describe('getTaskAttachments', () => {
    const filterOptions: AttachmentFilterOptions = {
      limit: 10,
      offset: 0,
      mimeType: 'image/jpeg',
    };

    it('should successfully get task attachments with filters', async () => {
      // Arrange
      const attachments = [mockTaskAttachmentWithIncludes];
      const totalCount = 1;

      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.findMany as jest.Mock).mockResolvedValue(
        attachments,
      );
      (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(
        totalCount,
      );

      // Act
      const result = await service.getTaskAttachments(
        mockTask.id,
        mockUser.id,
        filterOptions,
      );

      // Assert
      expect(result.attachments).toEqual(attachments);
      expect(result.total).toBe(totalCount);
      expect(mocks.prisma.taskAttachment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            task_id: mockTask.id,
            mime_type: 'image/jpeg',
          },
          take: 10,
          skip: 0,
          orderBy: { created_at: new Date('desc') },
        }),
      );
    });

    it('should get attachments without filters', async () => {
      // Arrange
      const attachments = [mockTaskAttachmentWithIncludes];

      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.findMany as jest.Mock).mockResolvedValue(
        attachments,
      );
      (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(1);

      // Act
      const result = await service.getTaskAttachments(mockTask.id, mockUser.id);

      // Assert
      expect(result.attachments).toEqual(attachments);
      expect(mocks.prisma.taskAttachment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { task_id: mockTask.id },
          take: 50, // Default limit
          skip: 0, // Default offset
        }),
      );
    });

    it('should throw NotFoundException when task does not exist', async () => {
      // Arrange
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.getTaskAttachments(mockTask.id, mockUser.id, filterOptions),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getAttachment', () => {
    it('should successfully get a specific attachment', async () => {
      // Arrange
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        mockTaskAttachmentWithIncludes,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );

      // Act
      const result = await service.getAttachment(
        mockTaskAttachment.id,
        mockUser.id,
      );

      // Assert
      expect(result).toEqual(mockTaskAttachmentWithIncludes);
      expect(mocks.prisma.taskAttachment.findUnique).toHaveBeenCalledWith({
        where: { id: mockTaskAttachment.id },
        include: expect.any(Object),
      });
    });

    it('should throw NotFoundException when attachment does not exist', async () => {
      // Arrange
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        null,
      );

      // Act & Assert
      await expect(
        service.getAttachment('non-existent-id', mockUser.id),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.getAttachment('non-existent-id', mockUser.id),
      ).rejects.toThrow('Attachment not found');
    });

    it('should throw ForbiddenException when user has no access to attachment task', async () => {
      // Arrange
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        mockTaskAttachmentWithIncludes,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(null); // No access

      // Act & Assert
      await expect(
        service.getAttachment(mockTaskAttachment.id, 'other-user-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('downloadAttachment', () => {
    it('should successfully download an attachment', async () => {
      // Arrange
      const fileBuffer = Buffer.from('file content');
      const retrievalResult: FileRetrievalResult = {
        success: true,
        buffer: fileBuffer,
        mimeType: 'image/jpeg',
        originalName: 'photo.jpg',
        fileSize: 1024,
      };

      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        mockTaskAttachmentWithIncludes,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      mocks.fileUpload.retrieveFile.mockResolvedValue(retrievalResult);

      // Act
      const result = await service.downloadAttachment(
        mockTaskAttachment.id,
        mockUser.id,
      );

      // Assert
      expect(result.buffer).toEqual(fileBuffer);
      expect(result.mimeType).toBe('image/jpeg');
      expect(result.originalName).toBe('photo.jpg');
      expect(result.fileSize).toBe(1024);
      expect(mocks.fileUpload.retrieveFile).toHaveBeenCalledWith(
        mockTaskAttachment.upload_path,
        mockTaskAttachment.original_filename,
        mockTaskAttachment.mime_type,
      );
    });

    it('should throw NotFoundException when file retrieval fails', async () => {
      // Arrange
      const failedRetrieval: FileRetrievalResult = {
        success: false,
        mimeType: 'image/jpeg',
        originalName: 'photo.jpg',
        fileSize: 0,
        error: 'File not found',
      };

      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        mockTaskAttachmentWithIncludes,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      mocks.fileUpload.retrieveFile.mockResolvedValue(failedRetrieval);

      // Act & Assert
      await expect(
        service.downloadAttachment(mockTaskAttachment.id, mockUser.id),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.downloadAttachment(mockTaskAttachment.id, mockUser.id),
      ).rejects.toThrow('Attachment file not found or corrupted');
    });
  });

  describe('deleteAttachment', () => {
    it('should successfully delete an attachment when user is owner', async () => {
      // Arrange
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        mockTaskAttachmentWithIncludes,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.delete as jest.Mock).mockResolvedValue(
        undefined,
      );
      mocks.fileUpload.deleteFile.mockResolvedValue(true);

      // Act
      await service.deleteAttachment(mockTaskAttachment.id, mockUser.id);

      // Assert
      expect(mocks.prisma.taskAttachment.delete).toHaveBeenCalledWith({
        where: { id: mockTaskAttachment.id },
      });
      expect(mocks.fileUpload.deleteFile).toHaveBeenCalledWith(
        mockTaskAttachment.upload_path,
      );
      expect(mocks.activityLogging.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TASK_ATTACHMENT_DELETED',
          description: expect.stringContaining('Deleted attachment'),
        }),
      );
      expect(
        mocks.typedWebSocketEmitter.emitTaskAttachmentDeleted,
      ).toHaveBeenCalled();
    });

    it('should successfully delete attachment when user is project owner', async () => {
      // Arrange
      const attachmentByOtherUser = {
        ...mockTaskAttachmentWithIncludes,
        user_id: 'other-user-id',
      };
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        attachmentByOtherUser,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: mockProject.id,
        owner_id: mockUser.id,
      });
      (mocks.prisma.taskAttachment.delete as jest.Mock).mockResolvedValue(
        undefined,
      );
      mocks.fileUpload.deleteFile.mockResolvedValue(true);

      // Act
      await service.deleteAttachment(mockTaskAttachment.id, mockUser.id);

      // Assert
      expect(mocks.prisma.taskAttachment.delete).toHaveBeenCalled();
    });

    it('should successfully delete attachment when user is project admin', async () => {
      // Arrange
      const attachmentByOtherUser = {
        ...mockTaskAttachmentWithIncludes,
        user_id: 'other-user-id',
      };
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        attachmentByOtherUser,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
        role: 'ADMIN',
      });
      (mocks.prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: mockProject.id,
        owner_id: 'other-user-id',
      });
      (mocks.prisma.taskAttachment.delete as jest.Mock).mockResolvedValue(
        undefined,
      );
      mocks.fileUpload.deleteFile.mockResolvedValue(true);

      // Act
      await service.deleteAttachment(mockTaskAttachment.id, mockUser.id);

      // Assert
      expect(mocks.prisma.taskAttachment.delete).toHaveBeenCalled();
    });

    it('should throw ForbiddenException when user cannot delete attachment', async () => {
      // Arrange
      const attachmentByOtherUser = {
        ...mockTaskAttachmentWithIncludes,
        user_id: 'other-user-id',
      };
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        attachmentByOtherUser,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
        role: 'MEMBER', // Not admin
      });
      (mocks.prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: mockProject.id,
        owner_id: 'other-user-id', // Not project owner
      });

      // Act & Assert
      await expect(
        service.deleteAttachment(mockTaskAttachment.id, mockUser.id),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.deleteAttachment(mockTaskAttachment.id, mockUser.id),
      ).rejects.toThrow('You can only delete your own attachments');
    });

    it('should handle file deletion failure gracefully', async () => {
      // Arrange
      (mocks.prisma.taskAttachment.findUnique as jest.Mock).mockResolvedValue(
        mockTaskAttachmentWithIncludes,
      );
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.delete as jest.Mock).mockResolvedValue(
        undefined,
      );
      mocks.fileUpload.deleteFile.mockResolvedValue(false); // File deletion failed

      // Act - Should not throw error
      await service.deleteAttachment(mockTaskAttachment.id, mockUser.id);

      // Assert
      expect(mocks.prisma.taskAttachment.delete).toHaveBeenCalled(); // Database record still deleted
    });
  });

  describe('getAttachmentStats', () => {
    it('should successfully get attachment statistics', async () => {
      // Arrange
      const attachmentStats = [
        { mime_type: 'image/jpeg', file_size: 1024 },
        { mime_type: 'image/jpeg', file_size: 2048 },
        { mime_type: 'application/pdf', file_size: 4096 },
      ];

      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.findMany as jest.Mock).mockResolvedValue(
        attachmentStats,
      );

      // Act
      const result = await service.getAttachmentStats(mockTask.id, mockUser.id);

      // Assert
      expect(result.totalCount).toBe(3);
      expect(result.totalSize).toBe(7168); // 1024 + 2048 + 4096
      expect(result.typeBreakdown).toHaveLength(2);
      expect(result.typeBreakdown).toEqual(
        expect.arrayContaining([
          { mimeType: 'image/jpeg', count: 2, size: 3072 },
          { mimeType: 'application/pdf', count: 1, size: 4096 },
        ]),
      );
    });

    it('should return empty stats for task with no attachments', async () => {
      // Arrange
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
        mockTaskWithProject,
      );
      (mocks.prisma.taskAttachment.findMany as jest.Mock).mockResolvedValue([]);

      // Act
      const result = await service.getAttachmentStats(mockTask.id, mockUser.id);

      // Assert
      expect(result.totalCount).toBe(0);
      expect(result.totalSize).toBe(0);
      expect(result.typeBreakdown).toHaveLength(0);
    });

    it('should throw NotFoundException when task does not exist', async () => {
      // Arrange
      (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.getAttachmentStats('non-existent-task', mockUser.id),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('private methods', () => {
    describe('getTaskWithPermissionCheck', () => {
      it('should return task when user is project owner', async () => {
        // Arrange
        (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
          mockTaskWithProject,
        );

        // Act

        const result = await (service as any).getTaskWithPermissionCheck(
          mockTask.id,
          mockUser.id,
        );

        // Assert
        expect(result).toEqual(mockTaskWithProject);
      });

      it('should return task when user is project member', async () => {
        // Arrange
        const taskWithMember = {
          ...mockTaskWithProject,
          project: {
            ...mockTaskWithProject.project,
            owner_id: 'other-user-id',
            members: [{ role: 'MEMBER' }],
          },
        };
        (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
          taskWithMember,
        );

        // Act

        const result = await (service as any).getTaskWithPermissionCheck(
          mockTask.id,
          mockUser.id,
        );

        // Assert
        expect(result).toEqual(taskWithMember);
      });

      it('should throw ForbiddenException when user has no access', async () => {
        // Arrange
        const taskWithoutAccess = {
          ...mockTaskWithProject,
          project: {
            ...mockTaskWithProject.project,
            owner_id: 'other-user-id',
            members: [],
          },
        };
        (mocks.prisma.task.findUnique as jest.Mock).mockResolvedValue(
          taskWithoutAccess,
        );

        // Act & Assert
        await expect(
          (service as any).getTaskWithPermissionCheck(mockTask.id, mockUser.id),
        ).rejects.toThrow(ForbiddenException);
        await expect(
          (service as any).getTaskWithPermissionCheck(mockTask.id, mockUser.id),
        ).rejects.toThrow('You do not have access to this task');
      });
    });

    describe('checkAttachmentLimits', () => {
      it('should pass when under attachment limit', async () => {
        // Arrange
        (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(5);
        mocks.fileUpload.getUploadInfo.mockReturnValue({
          basePath: '/uploads',
          maxFileSize: 5 * 1024 * 1024,
          allowedTypes: ['image/jpeg'],
          maxFilesPerTask: 10,
        });

        // Act & Assert - Should not throw

        await (service as any).checkAttachmentLimits(mockTask.id);
      });

      it('should throw BadRequestException when at attachment limit', async () => {
        // Arrange
        (mocks.prisma.taskAttachment.count as jest.Mock).mockResolvedValue(10);
        mocks.fileUpload.getUploadInfo.mockReturnValue({
          basePath: '/uploads',
          maxFileSize: 5 * 1024 * 1024,
          allowedTypes: ['image/jpeg'],
          maxFilesPerTask: 10,
        });

        // Act & Assert
        await expect(
          (service as any).checkAttachmentLimits(mockTask.id),
        ).rejects.toThrow(BadRequestException);
      });
    });

    describe('canUserDeleteAttachment', () => {
      it('should return true when user owns the attachment', async () => {
        // Act

        const result = await (service as any).canUserDeleteAttachment(
          mockTaskAttachmentWithIncludes,
          mockUser.id,
        );

        // Assert
        expect(result).toBe(true);
      });

      it('should return true when user is project owner', async () => {
        // Arrange
        const attachmentByOther = {
          ...mockTaskAttachmentWithIncludes,
          user_id: 'other-user-id',
        };
        (mocks.prisma.project.findUnique as jest.Mock).mockResolvedValue({
          id: mockProject.id,
          owner_id: mockUser.id,
        });

        // Act

        const result = await (service as any).canUserDeleteAttachment(
          attachmentByOther,
          mockUser.id,
        );

        // Assert
        expect(result).toBe(true);
      });

      it('should return true when user is project admin', async () => {
        // Arrange
        const attachmentByOther = {
          ...mockTaskAttachmentWithIncludes,
          user_id: 'other-user-id',
        };
        (mocks.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
          role: 'ADMIN',
        });
        (mocks.prisma.project.findUnique as jest.Mock).mockResolvedValue({
          id: mockProject.id,
          owner_id: 'other-user-id',
        });

        // Act

        const result = await (service as any).canUserDeleteAttachment(
          attachmentByOther,
          mockUser.id,
        );

        // Assert
        expect(result).toBe(true);
      });

      it('should return false when user has no delete permission', async () => {
        // Arrange
        const attachmentByOther = {
          ...mockTaskAttachmentWithIncludes,
          user_id: 'other-user-id',
        };
        (mocks.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
          role: 'MEMBER',
        });
        (mocks.prisma.project.findUnique as jest.Mock).mockResolvedValue({
          id: mockProject.id,
          owner_id: 'other-user-id',
        });

        // Act

        const result = await (service as any).canUserDeleteAttachment(
          attachmentByOther,
          mockUser.id,
        );

        // Assert
        expect(result).toBe(false);
      });
    });
  });
});
