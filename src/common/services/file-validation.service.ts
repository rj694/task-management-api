import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as path from 'path';
import * as crypto from 'crypto';
import type { Configuration, FileUploadConfig } from '@config';

/**
 * File validation result interface
 */
export interface FileValidationResult {
  isValid: boolean;
  errors: string[];
  mimeType: string;
  fileSize: number;
  originalName: string;
  sanitizedName: string;
  fileExtension: string;
  checksum: string;
}

/**
 * File upload metadata interface
 */
export interface FileUploadMetadata {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
  filename?: string;
}

/**
 * Comprehensive file validation service with security checks
 */
@Injectable()
export class FileValidationService {
  private readonly logger = new Logger(FileValidationService.name);
  private readonly config: FileUploadConfig;

  /**
   * Dangerous file extensions that should never be allowed
   *
   * Focuses on truly dangerous executable and script files that pose security risks.
   * Office document formats are now validated by MIME type and magic bytes only,
   * allowing legitimate documents while maintaining security through content verification.
   */
  private readonly dangerousExtensions = new Set([
    // Windows executable files
    '.exe',
    '.scr',
    '.bat',
    '.cmd',
    '.com',
    '.msi',
    '.pif',

    // Script files with high risk
    '.vbs',
    '.vbe',
    '.ps1',
    '.ps2',
    '.psc1',
    '.psc2',
    '.msh',
    '.msh1',
    '.msh2',
    '.mshxml',
    '.msh1xml',
    '.msh2xml',

    // Windows system files
    '.scf',
    '.lnk',
    '.inf',
    '.reg',

    // Java executables (high risk)
    '.jar',

    // Remove .js, .doc, .xls, .ppt, .docm, .xlsm, .pptm, .zip, .rar, .7z
    // These are legitimate file types that should be validated by MIME type and content
  ]);

  /**
   * Magic bytes for file type detection
   */
  private readonly magicBytes = new Map([
    ['image/jpeg', [0xff, 0xd8, 0xff]],
    ['image/png', [0x89, 0x50, 0x4e, 0x47]],
    ['image/gif', [0x47, 0x49, 0x46]],
    ['application/pdf', [0x25, 0x50, 0x44, 0x46]],
    ['text/plain', []], // Text files don't have consistent magic bytes
    ['application/msword', [0xd0, 0xcf, 0x11, 0xe0]],
    [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      [0x50, 0x4b, 0x03, 0x04],
    ],
    ['application/vnd.ms-excel', [0xd0, 0xcf, 0x11, 0xe0]],
    [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      [0x50, 0x4b, 0x03, 0x04],
    ],
  ]);

  constructor(private readonly configService: ConfigService<Configuration>) {
    this.config = this.configService.get('fileUpload', { infer: true })!;
  }

  /**
   * Validate an uploaded file
   */
  async validateFile(file: FileUploadMetadata): Promise<FileValidationResult> {
    const errors: string[] = [];
    let mimeType = file.mimetype;
    const originalName = file.originalname;
    const fileSize = file.size;

    this.logger.debug(
      `Validating file: ${originalName}, size: ${fileSize}, mime: ${mimeType}`,
    );

    // Basic validation
    if (!file || !file.buffer) {
      errors.push('Invalid file data');
      return this.createValidationResult(
        false,
        errors,
        mimeType,
        fileSize,
        originalName,
      );
    }

    // File size validation
    if (fileSize > this.config.maxFileSize) {
      errors.push(
        `File size ${this.formatFileSize(fileSize)} exceeds maximum allowed size ${this.formatFileSize(this.config.maxFileSize)}`,
      );
    }

    if (fileSize === 0) {
      errors.push('File cannot be empty');
    }

    // File name validation
    const sanitizedName = this.sanitizeFileName(originalName);
    if (!sanitizedName) {
      errors.push('Invalid file name');
    }

    // File extension validation
    const fileExtension = path.extname(sanitizedName).toLowerCase();
    if (this.dangerousExtensions.has(fileExtension)) {
      errors.push(
        `File type ${fileExtension} is not allowed for security reasons`,
      );
    }

    // MIME type validation
    if (!this.config.allowedMimeTypes.includes(mimeType)) {
      errors.push(`File type ${mimeType} is not allowed`);
    }

    // Magic byte validation (file signature verification)
    const detectedMimeType = this.detectMimeTypeFromBuffer(file.buffer);
    if (detectedMimeType && detectedMimeType !== mimeType) {
      this.logger.warn(
        `MIME type mismatch: reported ${mimeType}, detected ${detectedMimeType}`,
      );
      // Update to detected MIME type if it's allowed
      if (this.config.allowedMimeTypes.includes(detectedMimeType)) {
        mimeType = detectedMimeType;
      } else {
        errors.push('File content does not match the declared file type');
      }
    }

    // Content validation for specific file types
    const contentValidationErrors = await this.validateFileContent(
      file.buffer,
      mimeType,
    );
    errors.push(...contentValidationErrors);

    // Generate file checksum for integrity
    const checksum = this.generateChecksum(file.buffer);

    return this.createValidationResult(
      errors.length === 0,
      errors,
      mimeType,
      fileSize,
      originalName,
      sanitizedName,
      fileExtension,
      checksum,
    );
  }

  /**
   * Sanitise file name to prevent path traversal and other attacks
   */
  private sanitizeFileName(fileName: string): string {
    if (!fileName) return '';

    // Remove path separators and other dangerous characters
    const sanitized = fileName
      .replace(/[/\\?%*:|"<>]/g, '') // Remove dangerous characters
      .replace(/\.\./g, '') // Remove path traversal
      .replace(/^\.*/, '') // Remove leading dots
      .trim();

    // Ensure file name is not empty after sanitisation
    if (!sanitized || sanitized.length === 0) {
      return '';
    }

    // Limit file name length
    const maxLength = 255;
    if (sanitized.length > maxLength) {
      const extension = path.extname(sanitized);
      const baseName = path.basename(sanitized, extension);
      return baseName.substring(0, maxLength - extension.length) + extension;
    }

    return sanitized;
  }

  /**
   * Detect MIME type from file buffer using magic bytes
   */
  private detectMimeTypeFromBuffer(buffer: Buffer): string | null {
    for (const entry of this.magicBytes.entries()) {
      const [mimeType, bytes] = entry;
      if (bytes.length === 0) continue; // Skip text files

      if (buffer.length >= bytes.length) {
        const matches = bytes.every((byte, index) => buffer[index] === byte);
        if (matches) {
          return mimeType;
        }
      }
    }
    return null;
  }

  /**
   * Validate file content for specific file types
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  private async validateFileContent(
    buffer: Buffer,
    mimeType: string,
  ): Promise<string[]> {
    const errors: string[] = [];

    try {
      switch (mimeType) {
        case 'image/jpeg':
          this.validateJpegContent(buffer, errors);
          break;
        case 'image/png':
          this.validatePngContent(buffer, errors);
          break;
        case 'application/pdf':
          this.validatePdfContent(buffer, errors);
          break;
        case 'text/plain':
          this.validateTextContent(buffer, errors);
          break;
        // Add more content validation as needed
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Content validation error: ${errorMessage}`);
      errors.push('File content validation failed');
    }

    return errors;
  }

  /**
   * Validate JPEG file content
   */
  private validateJpegContent(buffer: Buffer, errors: string[]): void {
    // Check JPEG start and end markers
    if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
      errors.push('Invalid JPEG file format');
      return;
    }

    // Check for JPEG end marker
    if (
      buffer.length < 2 ||
      buffer[buffer.length - 2] !== 0xff ||
      buffer[buffer.length - 1] !== 0xd9
    ) {
      errors.push('Corrupted JPEG file');
    }

    // Basic size check
    if (buffer.length < 100) {
      errors.push('JPEG file appears to be too small');
    }
  }

  /**
   * Validate PNG file content
   */
  private validatePngContent(buffer: Buffer, errors: string[]): void {
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

    if (buffer.length < pngSignature.length) {
      errors.push('Invalid PNG file - too small');
      return;
    }

    for (let i = 0; i < pngSignature.length; i++) {
      if (buffer[i] !== pngSignature[i]) {
        errors.push('Invalid PNG file signature');
        return;
      }
    }
  }

  /**
   * Validate PDF file content
   */
  private validatePdfContent(buffer: Buffer, errors: string[]): void {
    // PDF header check
    const pdfHeader = '%PDF-';
    if (buffer.length < pdfHeader.length) {
      errors.push('Invalid PDF file - too small');
      return;
    }

    const header = buffer.subarray(0, pdfHeader.length).toString('ascii');
    if (header !== pdfHeader) {
      errors.push('Invalid PDF file header');
    }

    // Look for PDF end marker
    const endMarker = '%%EOF';
    const tail = buffer.subarray(-20).toString('ascii');
    if (!tail.includes(endMarker)) {
      errors.push('PDF file appears to be incomplete');
    }
  }

  /**
   * Validate text file content
   */
  private validateTextContent(buffer: Buffer, errors: string[]): void {
    // Check for binary content in text files
    let binaryBytes = 0;
    const sampleSize = Math.min(buffer.length, 1024); // Check first 1KB

    for (let i = 0; i < sampleSize; i++) {
      const byte = buffer[i];
      // Allow common text characters and whitespace
      if (
        byte !== undefined &&
        byte < 32 &&
        byte !== 9 &&
        byte !== 10 &&
        byte !== 13
      ) {
        binaryBytes++;
      }
    }

    // If more than 5% binary bytes, likely not a text file
    if (binaryBytes / sampleSize > 0.05) {
      errors.push('File appears to contain binary data, not plain text');
    }
  }

  /**
   * Generate file checksum for integrity verification
   */
  private generateChecksum(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Format file size for human readable display
   */
  private formatFileSize(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }

  /**
   * Create validation result object
   */
  private createValidationResult(
    isValid: boolean,
    errors: string[],
    mimeType: string,
    fileSize: number,
    originalName: string,
    sanitizedName: string = '',
    fileExtension: string = '',
    checksum: string = '',
  ): FileValidationResult {
    return {
      isValid,
      errors,
      mimeType,
      fileSize,
      originalName,
      sanitizedName,
      fileExtension,
      checksum,
    };
  }

  /**
   * Check if file type is image
   */
  isImageFile(mimeType: string): boolean {
    return mimeType.startsWith('image/');
  }

  /**
   * Check if file type is document
   */
  isDocumentFile(mimeType: string): boolean {
    return mimeType.startsWith('application/') || mimeType === 'text/plain';
  }

  /**
   * Get allowed file extensions
   */
  getAllowedExtensions(): string[] {
    const extensionMap: { [key: string]: string } = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/gif': '.gif',
      'application/pdf': '.pdf',
      'text/plain': '.txt',
      'application/msword': '.doc',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        '.docx',
      'application/vnd.ms-excel': '.xls',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
        '.xlsx',
    };

    return this.config.allowedMimeTypes
      .map(mimeType => extensionMap[mimeType])
      .filter((ext): ext is string => Boolean(ext));
  }
}
