import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { AvatarService } from './avatar.service';
import { FileValidationService, FileUploadService } from '@common/services';
import type { FileUploadMetadata } from '@common/services/file-validation.service';

// Mock fs module while preserving original functionality for other parts
jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  promises: {
    writeFile: jest.fn(),
    readFile: jest.fn(),
    mkdir: jest.fn(),
    stat: jest.fn(),
    unlink: jest.fn(),
    access: jest.fn(),
  },
}));

// Create typed mockFs object that references the mocked fs.promises functions
const mockFs = fs.promises as jest.Mocked<typeof fs.promises>;

describe('AvatarService', () => {
  let service: AvatarService;
  let configService: jest.Mocked<ConfigService>;
  let fileValidationService: jest.Mocked<FileValidationService>;
  let fileUploadService: jest.Mocked<FileUploadService>;

  const mockConfig: { [key: string]: any } = {
    'fileUpload.uploadPath': 'uploads/tasks',
  };

  const validImageFile: FileUploadMetadata = {
    originalname: 'avatar.jpg',
    mimetype: 'image/jpeg',
    size: 1024 * 1024, // 1MB
    buffer: Buffer.from('fake-image-data'),
  };

  const validationResult = {
    isValid: true,
    errors: [],
    mimeType: 'image/jpeg',
    fileSize: 1024 * 1024,
    originalName: 'avatar.jpg',
    sanitizedName: 'avatar.jpg',
    fileExtension: '.jpg',
    checksum: 'abc123',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AvatarService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => mockConfig[key]),
          },
        },
        {
          provide: FileValidationService,
          useValue: {
            validateFile: jest.fn(),
          },
        },
        {
          provide: FileUploadService,
          useValue: {
            storeFile: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<AvatarService>(AvatarService);
    configService = module.get(ConfigService);
    fileValidationService = module.get(FileValidationService);
    fileUploadService = module.get(FileUploadService);

    // Reset all mocks
    jest.clearAllMocks();
  });

  describe('validateAvatar', () => {
    it('should validate a valid image file', async () => {
      fileValidationService.validateFile.mockResolvedValue(validationResult);

      const result = await service.validateAvatar(validImageFile);

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject file that exceeds size limit', async () => {
      const oversizedFile = {
        ...validImageFile,
        size: 3 * 1024 * 1024, // 3MB
      };

      const result = await service.validateAvatar(oversizedFile);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        'File size exceeds maximum of 2MB (received 3145728 bytes)',
      );
    });

    it('should reject non-image files', async () => {
      const textFile = {
        ...validImageFile,
        mimetype: 'text/plain',
      };

      const result = await service.validateAvatar(textFile);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        'Invalid file type. Allowed types: image/jpeg, image/png, image/gif, image/webp',
      );
    });

    it('should reject files that fail general validation', async () => {
      const invalidResult = {
        ...validationResult,
        isValid: false,
        errors: ['File is corrupted'],
      };

      fileValidationService.validateFile.mockResolvedValue(invalidResult);

      const result = await service.validateAvatar(validImageFile);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('File is corrupted');
    });

    it('should reject valid files with non-image MIME type after validation', async () => {
      const invalidMimeResult = {
        ...validationResult,
        mimeType: 'application/pdf',
      };

      fileValidationService.validateFile.mockResolvedValue(invalidMimeResult);

      const result = await service.validateAvatar(validImageFile);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('File type not allowed for avatars');
    });
  });

  describe('uploadAvatar', () => {
    beforeEach(() => {
      // Mock file system operations
      mockFs.access.mockRejectedValueOnce(
        new Error('Directory does not exist'),
      );
      mockFs.mkdir.mockResolvedValue(undefined);

      // Subsequent access calls for directory existence should succeed
      mockFs.access.mockResolvedValue(undefined);
    });

    it('should upload a valid avatar successfully', async () => {
      fileValidationService.validateFile.mockResolvedValue(validationResult);

      // Mock fs.promises.writeFile
      mockFs.writeFile.mockResolvedValue(undefined);

      const result = await service.uploadAvatar(validImageFile, 'user-123');

      expect(result.success).toBe(true);
      expect(result.avatarUrl).toMatch(
        /^\/uploads\/avatars\/user-123-.+\.jpg$/,
      );
      expect(result.fileSize).toBe(validImageFile.size);
      expect(result.mimeType).toBe(validationResult.mimeType);
    });

    it('should throw BadRequestException for invalid file', async () => {
      const invalidResult = {
        ...validationResult,
        isValid: false,
        errors: ['Invalid file type'],
      };

      fileValidationService.validateFile.mockResolvedValue(invalidResult);

      await expect(
        service.uploadAvatar(validImageFile, 'user-123'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should handle file write errors', async () => {
      fileValidationService.validateFile.mockResolvedValue(validationResult);
      mockFs.writeFile.mockRejectedValue(new Error('Disk full'));

      await expect(
        service.uploadAvatar(validImageFile, 'user-123'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('deleteAvatar', () => {
    it('should delete an existing avatar', async () => {
      mockFs.access.mockResolvedValue(undefined);
      mockFs.unlink.mockResolvedValue(undefined);

      await service.deleteAvatar('/uploads/avatars/test-avatar.jpg');

      expect(mockFs.unlink).toHaveBeenCalledWith(
        expect.stringContaining('test-avatar.jpg'),
      );
    });

    it('should handle non-existent files gracefully', async () => {
      mockFs.access.mockRejectedValue(new Error('File not found'));

      // Should not throw an error
      await expect(
        service.deleteAvatar('/uploads/avatars/non-existent.jpg'),
      ).resolves.toBeUndefined();
    });

    it('should skip deletion for non-local avatars', async () => {
      await service.deleteAvatar('https://example.com/avatar.jpg');

      expect(mockFs.unlink).not.toHaveBeenCalled();
    });

    it('should skip deletion for empty avatar URL', async () => {
      await service.deleteAvatar('');

      expect(mockFs.unlink).not.toHaveBeenCalled();
    });
  });

  describe('getAvatar', () => {
    it('should retrieve an existing avatar', async () => {
      const mockBuffer = Buffer.from('fake-image-data');

      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(mockBuffer);

      const result = await service.getAvatar('test-avatar.jpg');

      expect(result.buffer).toEqual(mockBuffer);
      expect(result.mimeType).toBe('image/jpeg');
      expect(result.filename).toBe('test-avatar.jpg');
    });

    it('should throw NotFoundException for non-existent avatar', async () => {
      mockFs.access.mockRejectedValue(new Error('File not found'));

      await expect(service.getAvatar('non-existent.jpg')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should handle different image file extensions', async () => {
      mockFs.access.mockResolvedValue(undefined);
      mockFs.readFile.mockResolvedValue(Buffer.from('png-data'));

      const result = await service.getAvatar('test-avatar.png');

      expect(result.mimeType).toBe('image/png');
    });
  });

  describe('replaceAvatar', () => {
    beforeEach(() => {
      mockFs.access
        .mockRejectedValueOnce(new Error('Directory does not exist'))
        .mockResolvedValue(undefined);
      mockFs.mkdir.mockResolvedValue(undefined);
      mockFs.unlink.mockResolvedValue(undefined);
    });

    it('should upload new avatar and delete old one', async () => {
      fileValidationService.validateFile.mockResolvedValue(validationResult);
      mockFs.writeFile.mockResolvedValue(undefined);

      const result = await service.replaceAvatar(
        '/uploads/avatars/old-avatar.jpg',
        validImageFile,
        'user-123',
      );

      expect(result.success).toBe(true);
      expect(mockFs.unlink).toHaveBeenCalledWith(
        expect.stringContaining('old-avatar.jpg'),
      );
    });

    it('should upload new avatar without deleting when no old avatar exists', async () => {
      fileValidationService.validateFile.mockResolvedValue(validationResult);
      mockFs.writeFile.mockResolvedValue(undefined);

      const result = await service.replaceAvatar(
        null,
        validImageFile,
        'user-123',
      );

      expect(result.success).toBe(true);
      expect(mockFs.unlink).not.toHaveBeenCalled();
    });

    it('should not delete old avatar if new upload fails', async () => {
      const invalidResult = {
        ...validationResult,
        isValid: false,
        errors: ['Invalid file'],
      };

      fileValidationService.validateFile.mockResolvedValue(invalidResult);

      await expect(
        service.replaceAvatar(
          '/uploads/avatars/old-avatar.jpg',
          validImageFile,
          'user-123',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockFs.unlink).not.toHaveBeenCalled();
    });
  });
});
