import {
  Injectable,
  BadRequestException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import type { Configuration } from '@config';
import { FileValidationService, FileUploadService } from '@common/services';
import type {
  FileUploadMetadata,
  FileValidationResult,
} from '@common/services/file-validation.service';

const unlink = promisify(fs.unlink);
const mkdir = promisify(fs.mkdir);
const access = promisify(fs.access);
const readFile = promisify(fs.readFile);

/**
 * Avatar upload result interface
 */
export interface AvatarUploadResult {
  success: boolean;
  avatarUrl: string;
  filename: string;
  fileSize: number;
  mimeType: string;
  error?: string;
}

/**
 * Avatar retrieval result interface
 */
export interface AvatarRetrievalResult {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

/**
 * Service for handling user avatar uploads and management
 *
 * Provides secure avatar upload functionality with:
 * - Image-only validation
 * - Size restrictions (2MB max)
 * - Automatic cleanup of old avatars
 * - Secure file storage
 */
@Injectable()
export class AvatarService {
  private readonly logger = new Logger(AvatarService.name);
  private readonly avatarPath: string;
  private readonly maxAvatarSize = 2 * 1024 * 1024; // 2MB
  private readonly allowedMimeTypes = [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
  ];
  private readonly maxDimension = 2048; // Max width or height

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly fileValidationService: FileValidationService,
    private readonly fileUploadService: FileUploadService,
  ) {
    // Set up avatar-specific upload path
    const baseUploadPath = this.configService.get('fileUpload.uploadPath', {
      infer: true,
    })!;
    this.avatarPath = path.resolve(
      process.cwd(),
      baseUploadPath.replace('tasks', 'avatars'),
    );
    void this.ensureAvatarDirectory();
  }

  /**
   * Ensure avatar directory exists
   */
  private async ensureAvatarDirectory(): Promise<void> {
    try {
      await access(this.avatarPath, fs.constants.W_OK);
    } catch {
      await mkdir(this.avatarPath, { recursive: true });
      this.logger.log(`Created avatar directory: ${this.avatarPath}`);
    }
  }

  /**
   * Validate avatar file
   */
  async validateAvatar(
    file: FileUploadMetadata,
  ): Promise<FileValidationResult> {
    // Check file size first
    if (file.size > this.maxAvatarSize) {
      return {
        isValid: false,
        errors: [
          `File size exceeds maximum of 2MB (received ${file.size} bytes)`,
        ],
        mimeType: file.mimetype,
        fileSize: file.size,
        originalName: file.originalname,
        sanitizedName: '',
        fileExtension: '',
        checksum: '',
      };
    }

    // Check MIME type
    if (!this.allowedMimeTypes.includes(file.mimetype)) {
      return {
        isValid: false,
        errors: [
          `Invalid file type. Allowed types: ${this.allowedMimeTypes.join(', ')}`,
        ],
        mimeType: file.mimetype,
        fileSize: file.size,
        originalName: file.originalname,
        sanitizedName: '',
        fileExtension: '',
        checksum: '',
      };
    }

    // Use the general file validation service for additional checks
    const validationResult =
      await this.fileValidationService.validateFile(file);

    // Override with avatar-specific validation
    if (
      validationResult.isValid &&
      !this.allowedMimeTypes.includes(validationResult.mimeType)
    ) {
      validationResult.isValid = false;
      validationResult.errors.push('File type not allowed for avatars');
    }

    return validationResult;
  }

  /**
   * Upload and store avatar file
   */
  async uploadAvatar(
    file: FileUploadMetadata,
    userId: string,
  ): Promise<AvatarUploadResult> {
    try {
      // Validate the avatar file
      const validationResult = await this.validateAvatar(file);

      if (!validationResult.isValid) {
        throw new BadRequestException(
          `Avatar validation failed: ${validationResult.errors.join(', ')}`,
        );
      }

      // Generate unique filename
      const fileExtension = path.extname(file.originalname);
      const filename = `${userId}-${uuidv4()}${fileExtension}`;
      const fullPath = path.join(this.avatarPath, filename);

      // Write file to disk
      await fs.promises.writeFile(fullPath, file.buffer);

      // Generate the avatar URL (relative path)
      const avatarUrl = `/uploads/avatars/${filename}`;

      this.logger.log(
        `Avatar uploaded successfully for user ${userId}: ${filename}`,
      );

      return {
        success: true,
        avatarUrl,
        filename,
        fileSize: file.size,
        mimeType: validationResult.mimeType,
      };
    } catch (error) {
      this.logger.error(`Failed to upload avatar for user ${userId}:`, error);

      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new BadRequestException('Failed to upload avatar');
    }
  }

  /**
   * Delete an avatar file
   */
  async deleteAvatar(avatarUrl: string): Promise<void> {
    if (!avatarUrl || !avatarUrl.includes('/uploads/avatars/')) {
      return; // Not a local avatar, skip deletion
    }

    try {
      const filename = path.basename(avatarUrl);
      const fullPath = path.join(this.avatarPath, filename);

      await access(fullPath, fs.constants.F_OK);
      await unlink(fullPath);

      this.logger.log(`Deleted avatar: ${filename}`);
    } catch (error) {
      // File doesn't exist or can't be deleted, log but don't throw
      this.logger.warn(`Could not delete avatar: ${avatarUrl}`, error);
    }
  }

  /**
   * Retrieve avatar file
   */
  async getAvatar(filename: string): Promise<AvatarRetrievalResult> {
    try {
      const fullPath = path.join(this.avatarPath, filename);

      // Check if file exists
      await access(fullPath, fs.constants.R_OK);

      // Read file
      const buffer = await readFile(fullPath);

      // Determine MIME type from extension
      const ext = path.extname(filename).toLowerCase();
      const mimeTypeMap: Record<string, string> = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
      };

      const mimeType = mimeTypeMap[ext] || 'application/octet-stream';

      return {
        buffer,
        mimeType,
        filename,
      };
    } catch {
      throw new NotFoundException('Avatar not found');
    }
  }

  /**
   * Clean up old avatar when uploading new one
   */
  async replaceAvatar(
    oldAvatarUrl: string | null,
    file: FileUploadMetadata,
    userId: string,
  ): Promise<AvatarUploadResult> {
    // Upload new avatar first
    const result = await this.uploadAvatar(file, userId);

    // If successful, delete old avatar
    if (result.success && oldAvatarUrl) {
      await this.deleteAvatar(oldAvatarUrl);
    }

    return result;
  }
}
