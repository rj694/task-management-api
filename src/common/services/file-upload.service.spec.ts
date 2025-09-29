import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  Logger,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { FileUploadService } from './file-upload.service';
import type { Configuration, FileUploadConfig } from '@config';
import type {
  FileUploadMetadata,
  FileValidationResult,
} from './file-validation.service';
import * as fs from 'fs';

// Mock fs module completely
jest.mock('fs', () => ({
  writeFile: jest.fn(),
  unlink: jest.fn(),
  mkdir: jest.fn(),
  stat: jest.fn(),
  readFile: jest.fn(),
  promises: {
    writeFile: jest.fn(),
    unlink: jest.fn(),
    mkdir: jest.fn(),
    stat: jest.fn(),
    readFile: jest.fn(),
  },
}));

describe('FileUploadService', () => {
  let service: FileUploadService;
  let configService: jest.Mocked<ConfigService<Configuration>>;

  const mockFileUploadConfig: FileUploadConfig = {
    maxFileSize: 5 * 1024 * 1024, // 5MB
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/gif',
      'application/pdf',
      'text/plain',
    ],
    uploadPath: 'uploads',
    maxFilesPerTask: 10,
    preserveOriginalName: true,
    enableVirusScan: false,
    generateThumbnails: false,
  };

  // Mock fs promises
  const mockWriteFile = fs.promises.writeFile as jest.MockedFunction<
    typeof fs.promises.writeFile
  >;
  const mockUnlink = fs.promises.unlink as jest.MockedFunction<
    typeof fs.promises.unlink
  >;
  const mockMkdir = fs.promises.mkdir as jest.MockedFunction<
    typeof fs.promises.mkdir
  >;
  const mockStat = fs.promises.stat as jest.MockedFunction<
    typeof fs.promises.stat
  >;
  const mockReadFile = fs.promises.readFile as jest.MockedFunction<
    typeof fs.promises.readFile
  >;

  const createMockFile = (
    overrides: Partial<FileUploadMetadata> = {},
  ): FileUploadMetadata => ({
    originalname: 'test.jpg',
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
    originalName: 'test.jpg',
    sanitizedName: 'test.jpg',
    fileExtension: '.jpg',
    checksum: 'mock-checksum-123',
    ...overrides,
  });

  const createMockStats = (overrides: Partial<fs.Stats> = {}): fs.Stats =>
    ({
      size: 1024,
      isFile: jest.fn().mockReturnValue(true),
      isDirectory: jest.fn().mockReturnValue(false),
      mtime: new Date('2023-01-01'),
      ...overrides,
    }) as unknown as fs.Stats;

  beforeEach(async () => {
    // Clear all mocks first
    jest.clearAllMocks();

    // Mock the Logger to prevent noisy test output
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    // Mock Date for consistent timestamps
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2023-01-15'));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FileUploadService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(mockFileUploadConfig),
          },
        },
      ],
    }).compile();

    service = module.get<FileUploadService>(FileUploadService);
    configService = module.get(ConfigService);
  });

  afterEach(() => {
    // Restore all mocks after each test
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('storeFile', () => {
    it('should successfully store a valid file', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: 'photo.jpg',
        size: 1024,
      });
      const mockValidation = createMockValidationResult({
        sanitizedName: 'photo.jpg',
        fileExtension: '.jpg',
        checksum: 'abc123',
      });

      mockStat
        .mockRejectedValueOnce(new Error('Directory does not exist')) // First call - directory check fails
        .mockResolvedValueOnce(createMockStats({ size: 1024 })); // Second call - file verification

      // Act
      const result = await service.storeFile(mockFile, mockValidation);

      // Assert
      expect(result.success).toBe(true);
      expect(result.storedFilename).toMatch(/^[a-f0-9-]+_photo\.jpg$/); // UUID_photo.jpg format
      expect(result.uploadPath).toBe(`2023/01/15/${result.storedFilename}`);
      expect(result.fileSize).toBe(1024);
      expect(result.checksum).toBe('abc123');
      expect(mockMkdir).toHaveBeenCalledWith(
        expect.stringContaining('2023/01/15'),
        { recursive: true },
      );
      expect(mockWriteFile).toHaveBeenCalledWith(
        expect.any(String),
        mockFile.buffer,
      );
    });

    it('should create directory structure if it does not exist', async () => {
      // Arrange
      const mockFile = createMockFile();
      const mockValidation = createMockValidationResult();

      mockStat
        .mockRejectedValueOnce(new Error('ENOENT')) // Directory does not exist
        .mockResolvedValueOnce(createMockStats({ size: 1024 })); // File verification

      // Act
      await service.storeFile(mockFile, mockValidation);

      // Assert
      expect(mockMkdir).toHaveBeenCalledWith(
        expect.stringContaining('uploads/2023/01/15'),
        { recursive: true },
      );
    });

    it('should not create directory if it already exists', async () => {
      // Arrange
      const mockFile = createMockFile();
      const mockValidation = createMockValidationResult();

      mockStat.mockResolvedValue(createMockStats({ size: 1024 })); // Directory and file both exist

      // Act
      await service.storeFile(mockFile, mockValidation);

      // Assert
      expect(mockMkdir).not.toHaveBeenCalled();
    });

    it('should reject invalid file validation', async () => {
      // Arrange
      const mockFile = createMockFile();
      const mockValidation = createMockValidationResult({
        isValid: false,
        errors: ['File too large', 'Invalid format'],
      });

      // Act & Assert
      await expect(service.storeFile(mockFile, mockValidation)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.storeFile(mockFile, mockValidation)).rejects.toThrow(
        'File validation failed: File too large, Invalid format',
      );
    });

    it('should handle file size mismatch during verification', async () => {
      // Arrange
      const mockFile = createMockFile({ size: 1024 });
      const mockValidation = createMockValidationResult();

      mockStat
        .mockRejectedValueOnce(new Error('ENOENT')) // Directory check
        .mockResolvedValueOnce(createMockStats({ size: 2048 })); // Wrong file size

      // Act & Assert
      await expect(service.storeFile(mockFile, mockValidation)).rejects.toThrow(
        InternalServerErrorException,
      );
      await expect(service.storeFile(mockFile, mockValidation)).rejects.toThrow(
        'File storage verification failed - size mismatch',
      );
      expect(mockUnlink).toHaveBeenCalled(); // Should clean up partial file
    });

    it('should handle storage errors gracefully', async () => {
      // Arrange
      const mockFile = createMockFile();
      const mockValidation = createMockValidationResult();

      mockWriteFile.mockRejectedValue(new Error('Disk full'));

      // Act
      const result = await service.storeFile(mockFile, mockValidation);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Disk full');
    });

    it('should generate UUID-based filenames when preserveOriginalName is false', async () => {
      // Arrange
      configService.get.mockReturnValue({
        ...mockFileUploadConfig,
        preserveOriginalName: false,
      });

      const mockFile = createMockFile({ originalname: 'photo.jpg' });
      const mockValidation = createMockValidationResult({
        sanitizedName: 'photo.jpg',
        fileExtension: '.jpg',
      });

      mockStat
        .mockRejectedValueOnce(new Error('ENOENT'))
        .mockResolvedValueOnce(createMockStats({ size: 1024 }));

      // Recreate service with new config
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          FileUploadService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      const newService = module.get<FileUploadService>(FileUploadService);

      // Act
      const result = await newService.storeFile(mockFile, mockValidation);

      // Assert
      expect(result.success).toBe(true);
      expect(result.storedFilename).toMatch(/^[a-f0-9-]+\.jpg$/); // UUID.jpg format (no original name)
    });
  });

  describe('retrieveFile', () => {
    it('should successfully retrieve an existing file', async () => {
      // Arrange
      const uploadPath = '2023/01/15/test-file.jpg';
      const originalName = 'photo.jpg';
      const mimeType = 'image/jpeg';
      const fileBuffer = Buffer.from('file content');

      mockStat.mockResolvedValue(
        createMockStats({
          size: fileBuffer.length,
          isFile: jest.fn().mockReturnValue(true),
        }),
      );
      mockReadFile.mockResolvedValue(fileBuffer);

      // Act
      const result = await service.retrieveFile(
        uploadPath,
        originalName,
        mimeType,
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.buffer).toEqual(fileBuffer);
      expect(result.mimeType).toBe(mimeType);
      expect(result.originalName).toBe(originalName);
      expect(result.fileSize).toBe(fileBuffer.length);
    });

    it('should reject path traversal attempts', async () => {
      // Arrange
      const maliciousPath = '../../../etc/passwd';
      const originalName = 'innocent.txt';
      const mimeType = 'text/plain';

      // Act
      const result = await service.retrieveFile(
        maliciousPath,
        originalName,
        mimeType,
      );

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid file path - path traversal detected');
      expect(mockStat).not.toHaveBeenCalled();
      expect(mockReadFile).not.toHaveBeenCalled();
    });

    it('should handle non-existent files', async () => {
      // Arrange
      const uploadPath = '2023/01/15/missing-file.jpg';
      const originalName = 'photo.jpg';
      const mimeType = 'image/jpeg';

      mockStat.mockRejectedValue(
        new Error('ENOENT: no such file or directory'),
      );

      // Act
      const result = await service.retrieveFile(
        uploadPath,
        originalName,
        mimeType,
      );

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('ENOENT: no such file or directory');
    });

    it('should handle directories instead of files', async () => {
      // Arrange
      const uploadPath = '2023/01/15/directory';
      const originalName = 'photo.jpg';
      const mimeType = 'image/jpeg';

      mockStat.mockResolvedValue(
        createMockStats({
          isFile: jest.fn().mockReturnValue(false),
        }),
      );

      // Act
      const result = await service.retrieveFile(
        uploadPath,
        originalName,
        mimeType,
      );

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('File not found or is not a regular file');
    });

    it('should handle file read errors', async () => {
      // Arrange
      const uploadPath = '2023/01/15/corrupted-file.jpg';
      const originalName = 'photo.jpg';
      const mimeType = 'image/jpeg';

      mockStat.mockResolvedValue(
        createMockStats({
          size: 1024,
          isFile: jest.fn().mockReturnValue(true),
        }),
      );
      mockReadFile.mockRejectedValue(new Error('Permission denied'));

      // Act
      const result = await service.retrieveFile(
        uploadPath,
        originalName,
        mimeType,
      );

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Permission denied');
    });
  });

  describe('deleteFile', () => {
    it('should successfully delete an existing file', async () => {
      // Arrange
      const uploadPath = '2023/01/15/test-file.jpg';

      mockStat.mockResolvedValue(createMockStats());
      mockUnlink.mockResolvedValue(undefined);

      // Act
      const result = await service.deleteFile(uploadPath);

      // Assert
      expect(result).toBe(true);
      expect(mockStat).toHaveBeenCalledWith(
        expect.stringContaining(uploadPath),
      );
      expect(mockUnlink).toHaveBeenCalledWith(
        expect.stringContaining(uploadPath),
      );
    });

    it('should handle absolute paths correctly', async () => {
      // Arrange
      const absolutePath = '/home/user/uploads/2023/01/15/test-file.jpg';

      mockStat.mockResolvedValue(createMockStats());
      mockUnlink.mockResolvedValue(undefined);

      // Act
      const result = await service.deleteFile(absolutePath);

      // Assert
      expect(result).toBe(true);
      expect(mockUnlink).toHaveBeenCalledWith(absolutePath);
    });

    it('should reject path traversal attempts', async () => {
      // Arrange
      const maliciousPath = '../../../etc/passwd';

      // Act
      const result = await service.deleteFile(maliciousPath);

      // Assert
      expect(result).toBe(false);
      expect(mockStat).not.toHaveBeenCalled();
      expect(mockUnlink).not.toHaveBeenCalled();
    });

    it('should return true for non-existent files (idempotent)', async () => {
      // Arrange
      const uploadPath = '2023/01/15/non-existent-file.jpg';

      mockStat.mockRejectedValue(new Error('ENOENT'));

      // Act
      const result = await service.deleteFile(uploadPath);

      // Assert
      expect(result).toBe(true); // Consider non-existent files as successfully deleted
      expect(mockUnlink).not.toHaveBeenCalled();
    });

    it('should handle deletion errors gracefully', async () => {
      // Arrange
      const uploadPath = '2023/01/15/protected-file.jpg';

      mockStat.mockResolvedValue(createMockStats());
      mockUnlink.mockRejectedValue(new Error('Permission denied'));

      // Act
      const result = await service.deleteFile(uploadPath);

      // Assert
      expect(result).toBe(false);
    });
  });

  describe('fileExists', () => {
    it('should return true for existing files', async () => {
      // Arrange
      const uploadPath = '2023/01/15/test-file.jpg';

      mockStat.mockResolvedValue(
        createMockStats({
          isFile: jest.fn().mockReturnValue(true),
        }),
      );

      // Act
      const result = await service.fileExists(uploadPath);

      // Assert
      expect(result).toBe(true);
    });

    it('should return false for directories', async () => {
      // Arrange
      const uploadPath = '2023/01/15/directory';

      mockStat.mockResolvedValue(
        createMockStats({
          isFile: jest.fn().mockReturnValue(false),
        }),
      );

      // Act
      const result = await service.fileExists(uploadPath);

      // Assert
      expect(result).toBe(false);
    });

    it('should return false for non-existent paths', async () => {
      // Arrange
      const uploadPath = '2023/01/15/missing-file.jpg';

      mockStat.mockRejectedValue(new Error('ENOENT'));

      // Act
      const result = await service.fileExists(uploadPath);

      // Assert
      expect(result).toBe(false);
    });

    it('should reject path traversal attempts', async () => {
      // Arrange
      const maliciousPath = '../../../etc/passwd';

      // Act
      const result = await service.fileExists(maliciousPath);

      // Assert
      expect(result).toBe(false);
      expect(mockStat).not.toHaveBeenCalled();
    });
  });

  describe('getFileSize', () => {
    it('should return file size for existing files', async () => {
      // Arrange
      const uploadPath = '2023/01/15/test-file.jpg';
      const fileSize = 2048;

      mockStat.mockResolvedValue(createMockStats({ size: fileSize }));

      // Act
      const result = await service.getFileSize(uploadPath);

      // Assert
      expect(result).toBe(fileSize);
    });

    it('should return 0 for non-existent files', async () => {
      // Arrange
      const uploadPath = '2023/01/15/missing-file.jpg';

      mockStat.mockRejectedValue(new Error('ENOENT'));

      // Act
      const result = await service.getFileSize(uploadPath);

      // Assert
      expect(result).toBe(0);
    });

    it('should reject path traversal attempts', async () => {
      // Arrange
      const maliciousPath = '../../../etc/passwd';

      // Act
      const result = await service.getFileSize(maliciousPath);

      // Assert
      expect(result).toBe(0);
      expect(mockStat).not.toHaveBeenCalled();
    });
  });

  describe('getFileModificationTime', () => {
    it('should return modification time for existing files', async () => {
      // Arrange
      const uploadPath = '2023/01/15/test-file.jpg';
      const modTime = new Date('2023-01-10');

      mockStat.mockResolvedValue(createMockStats({ mtime: modTime }));

      // Act
      const result = await service.getFileModificationTime(uploadPath);

      // Assert
      expect(result).toEqual(modTime);
    });

    it('should return null for non-existent files', async () => {
      // Arrange
      const uploadPath = '2023/01/15/missing-file.jpg';

      mockStat.mockRejectedValue(new Error('ENOENT'));

      // Act
      const result = await service.getFileModificationTime(uploadPath);

      // Assert
      expect(result).toBeNull();
    });

    it('should reject path traversal attempts', async () => {
      // Arrange
      const maliciousPath = '../../../etc/passwd';

      // Act
      const result = await service.getFileModificationTime(maliciousPath);

      // Assert
      expect(result).toBeNull();
      expect(mockStat).not.toHaveBeenCalled();
    });
  });

  describe('getUploadInfo', () => {
    it('should return upload configuration', () => {
      // Act
      const result = service.getUploadInfo();

      // Assert
      expect(result).toEqual({
        basePath: expect.stringContaining('uploads'),
        maxFileSize: 5 * 1024 * 1024,
        allowedTypes: [
          'image/jpeg',
          'image/png',
          'image/gif',
          'application/pdf',
          'text/plain',
        ],
        maxFilesPerTask: 10,
      });
    });
  });

  describe('cleanupOrphanedFiles', () => {
    it('should log cleanup operation', async () => {
      // Arrange
      const referencedPaths = ['file1.jpg', 'file2.pdf', 'file3.png'];

      // Act
      const result = await service.cleanupOrphanedFiles(referencedPaths);

      // Assert
      expect(result).toBe(0); // Currently returns 0 as it's a placeholder
    });

    it('should handle cleanup errors gracefully', async () => {
      // Arrange
      const referencedPaths = ['file1.jpg'];

      // Mock an error condition
      const originalImplementation = service.cleanupOrphanedFiles;
      jest
        .spyOn(service, 'cleanupOrphanedFiles')
        .mockRejectedValue(new Error('Cleanup error'));

      // Act
      const result = await service.cleanupOrphanedFiles(referencedPaths);

      // Assert
      expect(result).toBe(0);

      // Restore
      service.cleanupOrphanedFiles = originalImplementation;
    });
  });

  describe('getDirectorySize', () => {
    it('should return directory size calculation', async () => {
      // Act
      const result = await service.getDirectorySize();

      // Assert
      expect(result).toBe(0); // Currently returns 0 as it's a placeholder
    });

    it('should handle custom directory path', async () => {
      // Act
      const result = await service.getDirectorySize('/custom/path');

      // Assert
      expect(result).toBe(0);
    });
  });

  describe('private methods', () => {
    it('should generate correct date-based paths', () => {
      // Arrange - Using mocked date 2023-01-15
      const service2 = new FileUploadService(configService);

      // Act - Access private method via type assertion
      const result = (service2 as any).generateDateBasedPath();

      // Assert
      expect(result).toBe('2023/01/15');
    });

    it('should generate unique stored filenames with original name preservation', () => {
      // Arrange
      const service2 = new FileUploadService(configService);

      // Act - Access private method
      const result1 = (service2 as any).generateStoredFilename(
        'photo.jpg',
        '.jpg',
      );
      const result2 = (service2 as any).generateStoredFilename(
        'photo.jpg',
        '.jpg',
      );

      // Assert
      expect(result1).toMatch(/^[a-f0-9-]+_photo\.jpg$/);
      expect(result2).toMatch(/^[a-f0-9-]+_photo\.jpg$/);
      expect(result1).not.toBe(result2); // Should be unique
    });

    it('should generate UUID-only filenames when original name preservation is disabled', () => {
      // Arrange
      configService.get.mockReturnValue({
        ...mockFileUploadConfig,
        preserveOriginalName: false,
      });

      const service2 = new FileUploadService(configService);

      // Act
      const result = (service2 as any).generateStoredFilename(
        'photo.jpg',
        '.jpg',
      );

      // Assert
      expect(result).toMatch(/^[a-f0-9-]+\.jpg$/);
      expect(result).not.toContain('photo');
    });

    it('should sanitise original names in stored filenames', () => {
      // Arrange
      const service2 = new FileUploadService(configService);

      // Act
      const result = (service2 as any).generateStoredFilename(
        'my file!@#$%.jpg',
        '.jpg',
      );

      // Assert
      expect(result).toMatch(/^[a-f0-9-]+_my_file_____\.jpg$/);
      expect(result).not.toContain('!@#$%');
    });
  });
});
