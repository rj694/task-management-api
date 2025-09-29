import {
  Injectable,
  InternalServerErrorException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import type { Configuration, FileUploadConfig } from '@config';
import type {
  FileValidationResult,
  FileUploadMetadata,
} from './file-validation.service';

const writeFile = promisify(fs.writeFile);
const unlink = promisify(fs.unlink);
const mkdir = promisify(fs.mkdir);
const stat = promisify(fs.stat);
const readFile = promisify(fs.readFile);

/**
 * File storage result interface
 */
export interface FileStorageResult {
  success: boolean;
  storedFilename: string;
  uploadPath: string;
  fullPath: string;
  fileSize: number;
  checksum: string;
  error?: string;
}

/**
 * File retrieval result interface
 */
export interface FileRetrievalResult {
  success: boolean;
  buffer?: Buffer;
  mimeType: string;
  originalName: string;
  fileSize: number;
  error?: string;
}

/**
 * File storage service for handling file uploads and retrieval
 */
@Injectable()
export class FileUploadService {
  private readonly logger = new Logger(FileUploadService.name);
  private readonly config: FileUploadConfig;
  private readonly baseUploadPath: string;

  constructor(private readonly configService: ConfigService<Configuration>) {
    this.config = this.configService.get('fileUpload', { infer: true })!;
    this.baseUploadPath = path.resolve(process.cwd(), this.config.uploadPath);
    this.logger.log(
      `File upload service initialized with path: ${this.baseUploadPath}`,
    );
  }

  /**
   * Store a validated file to the filesystem
   */
  async storeFile(
    file: FileUploadMetadata,
    validationResult: FileValidationResult,
  ): Promise<FileStorageResult> {
    try {
      if (!validationResult.isValid) {
        throw new BadRequestException(
          `File validation failed: ${validationResult.errors.join(', ')}`,
        );
      }

      // Generate unique filename
      const storedFilename = this.generateStoredFilename(
        validationResult.sanitizedName,
        validationResult.fileExtension,
      );

      // Create directory structure
      const dateBasedPath = this.generateDateBasedPath();
      const fullDirectoryPath = path.join(this.baseUploadPath, dateBasedPath);
      await this.ensureDirectoryExists(fullDirectoryPath);

      // Full file path
      const fullFilePath = path.join(fullDirectoryPath, storedFilename);
      const relativePath = path.join(dateBasedPath, storedFilename);

      // Write file to disk
      await writeFile(fullFilePath, file.buffer);

      // Verify file was written correctly
      const stats = await stat(fullFilePath);
      if (stats.size !== file.size) {
        // Clean up partial file
        await this.deleteFile(fullFilePath);
        throw new InternalServerErrorException(
          'File storage verification failed - size mismatch',
        );
      }

      this.logger.log(
        `File stored successfully: ${storedFilename} (${file.size} bytes)`,
      );

      return {
        success: true,
        storedFilename,
        uploadPath: relativePath,
        fullPath: fullFilePath,
        fileSize: file.size,
        checksum: validationResult.checksum,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to store file ${file.originalname}: ${errorMessage}`,
        errorStack,
      );

      return {
        success: false,
        storedFilename: '',
        uploadPath: '',
        fullPath: '',
        fileSize: 0,
        checksum: '',
        error: errorMessage,
      };
    }
  }

  /**
   * Retrieve a file from the filesystem
   */
  async retrieveFile(
    uploadPath: string,
    originalName: string,
    mimeType: string,
  ): Promise<FileRetrievalResult> {
    try {
      const fullPath = path.resolve(this.baseUploadPath, uploadPath);

      // Security check - ensure path is within upload directory
      if (!fullPath.startsWith(this.baseUploadPath)) {
        throw new BadRequestException(
          'Invalid file path - path traversal detected',
        );
      }

      // Check if file exists
      const stats = await stat(fullPath);
      if (!stats.isFile()) {
        throw new BadRequestException(
          'File not found or is not a regular file',
        );
      }

      // Read file
      const buffer = await readFile(fullPath);

      this.logger.debug(`File retrieved: ${uploadPath} (${stats.size} bytes)`);

      return {
        success: true,
        buffer,
        mimeType,
        originalName,
        fileSize: stats.size,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to retrieve file ${uploadPath}: ${errorMessage}`,
        errorStack,
      );

      return {
        success: false,
        mimeType,
        originalName,
        fileSize: 0,
        error: errorMessage,
      };
    }
  }

  /**
   * Delete a file from the filesystem
   */
  async deleteFile(uploadPath: string): Promise<boolean> {
    try {
      let fullPath: string;

      // Handle both relative and absolute paths
      if (path.isAbsolute(uploadPath)) {
        fullPath = uploadPath;
      } else {
        fullPath = path.resolve(this.baseUploadPath, uploadPath);
      }

      // Security check - ensure path is within upload directory
      if (!fullPath.startsWith(this.baseUploadPath)) {
        this.logger.error(`Path traversal attempt detected: ${uploadPath}`);
        return false;
      }

      // Check if file exists
      try {
        await stat(fullPath);
      } catch {
        this.logger.warn(
          `Attempted to delete non-existent file: ${uploadPath}`,
        );
        return true; // File doesn't exist, consider deletion successful
      }

      // Delete file
      await unlink(fullPath);

      this.logger.log(`File deleted: ${uploadPath}`);
      return true;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to delete file ${uploadPath}: ${errorMessage}`,
        errorStack,
      );
      return false;
    }
  }

  /**
   * Check if a file exists
   */
  async fileExists(uploadPath: string): Promise<boolean> {
    try {
      const fullPath = path.resolve(this.baseUploadPath, uploadPath);

      // Security check
      if (!fullPath.startsWith(this.baseUploadPath)) {
        return false;
      }

      const stats = await stat(fullPath);
      return stats.isFile();
    } catch {
      return false;
    }
  }

  /**
   * Get file size
   */
  async getFileSize(uploadPath: string): Promise<number> {
    try {
      const fullPath = path.resolve(this.baseUploadPath, uploadPath);

      // Security check
      if (!fullPath.startsWith(this.baseUploadPath)) {
        return 0;
      }

      const stats = await stat(fullPath);
      return stats.size;
    } catch {
      return 0;
    }
  }

  /**
   * Get file modification time
   */
  async getFileModificationTime(uploadPath: string): Promise<Date | null> {
    try {
      const fullPath = path.resolve(this.baseUploadPath, uploadPath);

      // Security check
      if (!fullPath.startsWith(this.baseUploadPath)) {
        return null;
      }

      const stats = await stat(fullPath);
      return stats.mtime;
    } catch {
      return null;
    }
  }

  /**
   * Clean up orphaned files (files not referenced in database)
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  async cleanupOrphanedFiles(referencedPaths: string[]): Promise<number> {
    try {
      // This is a simplified version - in production, you might want to
      // implement a more sophisticated cleanup mechanism
      const cleanedCount = 0;

      // For now, just log that cleanup would happen
      this.logger.log(
        `Cleanup would check ${referencedPaths.length} referenced files`,
      );

      // Note: Full orphan file detection could be implemented by walking
      // the directory tree and checking which files are not referenced

      return cleanedCount;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      this.logger.error(`Cleanup failed: ${errorMessage}`, errorStack);
      return 0;
    }
  }

  /**
   * Generate a unique stored filename
   */
  private generateStoredFilename(
    originalName: string,
    extension: string,
  ): string {
    const uuid = uuidv4();

    if (this.config.preserveOriginalName && originalName) {
      // Create a filename with UUID prefix and original name
      const baseName = path.basename(originalName, extension);
      const sanitizedBaseName = baseName.replace(/[^a-zA-Z0-9-_]/g, '_');
      return `${uuid}_${sanitizedBaseName}${extension}`;
    } else {
      // Use only UUID with extension
      return `${uuid}${extension}`;
    }
  }

  /**
   * Generate date-based directory path (YYYY/MM/DD)
   */
  private generateDateBasedPath(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');

    return path.join(String(year), month, day);
  }

  /**
   * Ensure directory exists, create if it doesn't
   */
  private async ensureDirectoryExists(dirPath: string): Promise<void> {
    try {
      await stat(dirPath);
    } catch {
      // Directory doesn't exist, create it
      await mkdir(dirPath, { recursive: true });
      this.logger.debug(`Created directory: ${dirPath}`);
    }
  }

  /**
   * Get upload directory info
   */
  getUploadInfo(): {
    basePath: string;
    maxFileSize: number;
    allowedTypes: string[];
    maxFilesPerTask: number;
  } {
    return {
      basePath: this.baseUploadPath,
      maxFileSize: this.config.maxFileSize,
      allowedTypes: this.config.allowedMimeTypes,
      maxFilesPerTask: this.config.maxFilesPerTask,
    };
  }

  /**
   * Calculate directory size (for monitoring)
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  async getDirectorySize(dirPath?: string): Promise<number> {
    try {
      const targetPath = dirPath || this.baseUploadPath;

      // This is a simplified version - in production you might want to
      // implement a more efficient directory size calculation
      const totalSize = 0;

      // For now, just return 0 - implement actual directory traversal if needed
      this.logger.debug(`Directory size check requested for: ${targetPath}`);

      return totalSize;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to calculate directory size: ${errorMessage}`);
      return 0;
    }
  }
}
