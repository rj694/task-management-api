import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { FileValidationService } from './file-validation.service';
import type { Configuration, FileUploadConfig } from '@config';
import type { FileUploadMetadata } from './file-validation.service';

describe('FileValidationService', () => {
  let service: FileValidationService;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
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

  const createMockFile = (
    overrides: Partial<FileUploadMetadata> = {},
  ): FileUploadMetadata => ({
    originalname: 'test.jpg',
    mimetype: 'image/jpeg',
    size: 1024,
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]), // JPEG header
    ...overrides,
  });

  beforeEach(async () => {
    // Clear all mocks first
    jest.clearAllMocks();

    // Mock the Logger to prevent noisy test output
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FileValidationService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(mockFileUploadConfig),
          },
        },
      ],
    }).compile();

    service = module.get<FileValidationService>(FileValidationService);
    configService = module.get(ConfigService);
  });

  afterEach(() => {
    // Restore all mocks after each test
    jest.restoreAllMocks();
  });

  describe('validateFile', () => {
    it('should successfully validate a valid JPEG file', async () => {
      // Arrange
      const jpegBuffer = Buffer.concat([
        Buffer.from([
          0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46,
        ]), // JPEG header
        Buffer.alloc(100, 0x00), // Content
        Buffer.from([0xff, 0xd9]), // JPEG end marker
      ]);
      const mockFile = createMockFile({
        originalname: 'photo.jpg',
        mimetype: 'image/jpeg',
        size: jpegBuffer.length,
        buffer: jpegBuffer,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.mimeType).toBe('image/jpeg');
      expect(result.fileSize).toBe(jpegBuffer.length);
      expect(result.originalName).toBe('photo.jpg');
      expect(result.sanitizedName).toBe('photo.jpg');
      expect(result.fileExtension).toBe('.jpg');
      expect(result.checksum).toBeDefined();
      expect(typeof result.checksum).toBe('string');
    });

    it('should successfully validate a valid PNG file', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: 'image.png',
        mimetype: 'image/png',
        size: 2048,
        buffer: Buffer.from([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
        ]),
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.mimeType).toBe('image/png');
      expect(result.fileExtension).toBe('.png');
    });

    it('should successfully validate a valid PDF file', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: 'document.pdf',
        mimetype: 'application/pdf',
        size: 3072,
        buffer: Buffer.concat([
          Buffer.from('%PDF-1.4\n'),
          Buffer.from('sample content'),
          Buffer.from('%%EOF'),
        ]),
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.mimeType).toBe('application/pdf');
      expect(result.fileExtension).toBe('.pdf');
    });

    it('should successfully validate a valid text file', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: 'notes.txt',
        mimetype: 'text/plain',
        size: 100,
        buffer: Buffer.from('This is a text file with normal content.'),
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.mimeType).toBe('text/plain');
      expect(result.fileExtension).toBe('.txt');
    });

    it('should reject file with invalid data', async () => {
      // Arrange
      const mockFile = {
        originalname: 'test.jpg',
        mimetype: 'image/jpeg',
        size: 1024,
        buffer: null as unknown as Buffer,
      };

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Invalid file data');
    });

    it('should reject file exceeding maximum size', async () => {
      // Arrange
      const mockFile = createMockFile({
        size: 6 * 1024 * 1024, // 6MB, exceeds 5MB limit
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/File size .+ exceeds maximum allowed size/),
        ]),
      );
    });

    it('should reject empty file', async () => {
      // Arrange
      const mockFile = createMockFile({
        size: 0,
        buffer: Buffer.alloc(0),
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('File cannot be empty');
    });

    it('should reject file with dangerous extension', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: 'malicious.exe',
        mimetype: 'application/octet-stream',
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toEqual(
        expect.arrayContaining([
          'File type .exe is not allowed for security reasons',
        ]),
      );
    });

    it('should reject file with disallowed MIME type', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: 'video.mp4',
        mimetype: 'video/mp4',
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('File type video/mp4 is not allowed');
    });

    it('should detect and correct MIME type mismatch', async () => {
      // Arrange - File claims to be text but has JPEG signature
      const jpegBuffer = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]), // JPEG header
        Buffer.alloc(100, 0x00), // Content
        Buffer.from([0xff, 0xd9]), // JPEG end marker
      ]);
      const mockFile = createMockFile({
        originalname: 'fake.txt',
        mimetype: 'text/plain',
        size: jpegBuffer.length,
        buffer: jpegBuffer,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.mimeType).toBe('image/jpeg'); // Should be corrected
    });

    it('should reject file with MIME type mismatch to disallowed type', async () => {
      // Arrange - File claims to be JPEG but has different signature
      const mockFile = createMockFile({
        originalname: 'fake.jpg',
        mimetype: 'image/jpeg',
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04]), // ZIP signature
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        'File content does not match the declared file type',
      );
    });

    it('should sanitise dangerous file names', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: '../../../etc/passwd',
        mimetype: 'text/plain',
        buffer: Buffer.from('safe content'),
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.sanitizedName).toBe('etcpasswd');
      expect(result.sanitizedName).not.toContain('../');
      expect(result.sanitizedName).not.toContain('/');
    });

    it('should handle empty file name after sanitisation', async () => {
      // Arrange
      const mockFile = createMockFile({
        originalname: '../../../',
        mimetype: 'text/plain',
        buffer: Buffer.from('content'),
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Invalid file name');
    });

    it('should truncate very long file names', async () => {
      // Arrange
      const longName = `${'a'.repeat(300)}.txt`;
      const mockFile = createMockFile({
        originalname: longName,
        mimetype: 'text/plain',
        buffer: Buffer.from('content'),
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.sanitizedName.length).toBeLessThanOrEqual(255);
      expect(result.sanitizedName.endsWith('.txt')).toBe(true);
    });
  });

  describe('validateJpegContent', () => {
    it('should validate correct JPEG structure', async () => {
      // Arrange
      const jpegBuffer = Buffer.from([
        0xff,
        0xd8, // JPEG start marker
        0xff,
        0xe0, // App0 marker
        ...Buffer.alloc(100, 0x00), // Content
        0xff,
        0xd9, // JPEG end marker
      ]);
      const mockFile = createMockFile({
        mimetype: 'image/jpeg',
        buffer: jpegBuffer,
        size: jpegBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject invalid JPEG start marker', async () => {
      // Arrange
      const invalidJpegBuffer = Buffer.from([
        0x00,
        0x00, // Invalid start
        0xff,
        0xe0,
        ...Buffer.alloc(100, 0x00),
        0xff,
        0xd9,
      ]);
      const mockFile = createMockFile({
        mimetype: 'image/jpeg',
        buffer: invalidJpegBuffer,
        size: invalidJpegBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Invalid JPEG file format');
    });

    it('should reject JPEG without end marker', async () => {
      // Arrange
      const incompleteJpegBuffer = Buffer.from([
        0xff,
        0xd8, // JPEG start marker
        0xff,
        0xe0,
        ...Buffer.alloc(100, 0x00),
        0x00,
        0x00, // Invalid end
      ]);
      const mockFile = createMockFile({
        mimetype: 'image/jpeg',
        buffer: incompleteJpegBuffer,
        size: incompleteJpegBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Corrupted JPEG file');
    });

    it('should reject JPEG files that are too small', async () => {
      // Arrange
      const tinyJpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xd9]); // Just markers
      const mockFile = createMockFile({
        mimetype: 'image/jpeg',
        buffer: tinyJpegBuffer,
        size: tinyJpegBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('JPEG file appears to be too small');
    });
  });

  describe('validatePngContent', () => {
    it('should validate correct PNG signature', async () => {
      // Arrange
      const pngBuffer = Buffer.from([
        0x89,
        0x50,
        0x4e,
        0x47,
        0x0d,
        0x0a,
        0x1a,
        0x0a, // PNG signature
        ...Buffer.alloc(100, 0x00), // Content
      ]);
      const mockFile = createMockFile({
        mimetype: 'image/png',
        buffer: pngBuffer,
        size: pngBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject PNG with invalid signature', async () => {
      // Arrange
      const invalidPngBuffer = Buffer.from([
        0x00,
        0x00,
        0x00,
        0x00,
        0x00,
        0x00,
        0x00,
        0x00, // Invalid signature
        ...Buffer.alloc(100, 0x00),
      ]);
      const mockFile = createMockFile({
        mimetype: 'image/png',
        buffer: invalidPngBuffer,
        size: invalidPngBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Invalid PNG file signature');
    });

    it('should reject PNG files that are too small', async () => {
      // Arrange
      const tinyPngBuffer = Buffer.from([0x89, 0x50]); // Incomplete signature
      const mockFile = createMockFile({
        mimetype: 'image/png',
        buffer: tinyPngBuffer,
        size: tinyPngBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Invalid PNG file - too small');
    });
  });

  describe('validatePdfContent', () => {
    it('should validate correct PDF structure', async () => {
      // Arrange
      const pdfBuffer = Buffer.concat([
        Buffer.from('%PDF-1.4\n'),
        Buffer.from('1 0 obj\n<< /Type /Catalog >>\nendobj\n'),
        Buffer.from('%%EOF'),
      ]);
      const mockFile = createMockFile({
        mimetype: 'application/pdf',
        buffer: pdfBuffer,
        size: pdfBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject PDF with invalid header', async () => {
      // Arrange
      const invalidPdfBuffer = Buffer.concat([
        Buffer.from('NOT-PDF-1.4\n'),
        Buffer.from('content'),
        Buffer.from('%%EOF'),
      ]);
      const mockFile = createMockFile({
        mimetype: 'application/pdf',
        buffer: invalidPdfBuffer,
        size: invalidPdfBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Invalid PDF file header');
    });

    it('should reject PDF without EOF marker', async () => {
      // Arrange
      const incompletePdfBuffer = Buffer.concat([
        Buffer.from('%PDF-1.4\n'),
        Buffer.from('content without end marker'),
      ]);
      const mockFile = createMockFile({
        mimetype: 'application/pdf',
        buffer: incompletePdfBuffer,
        size: incompletePdfBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('PDF file appears to be incomplete');
    });
  });

  describe('validateTextContent', () => {
    it('should validate clean text content', async () => {
      // Arrange
      const textBuffer = Buffer.from(
        'This is a normal text file with regular content.\nSecond line here.',
      );
      const mockFile = createMockFile({
        mimetype: 'text/plain',
        buffer: textBuffer,
        size: textBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject text file with too much binary content', async () => {
      // Arrange - Create buffer with mostly binary data
      const binaryBuffer = Buffer.alloc(1000);
      for (let i = 0; i < binaryBuffer.length; i++) {
        binaryBuffer[i] = i % 256; // Fill with binary values
      }
      const mockFile = createMockFile({
        mimetype: 'text/plain',
        buffer: binaryBuffer,
        size: binaryBuffer.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        'File appears to contain binary data, not plain text',
      );
    });

    it('should allow text with common whitespace characters', async () => {
      // Arrange
      const textWithWhitespace = Buffer.from(
        'Line 1\tTabbed\nNew line\rCarriage return',
      );
      const mockFile = createMockFile({
        mimetype: 'text/plain',
        buffer: textWithWhitespace,
        size: textWithWhitespace.length,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('utility methods', () => {
    it('should identify image files correctly', () => {
      expect(service.isImageFile('image/jpeg')).toBe(true);
      expect(service.isImageFile('image/png')).toBe(true);
      expect(service.isImageFile('image/gif')).toBe(true);
      expect(service.isImageFile('application/pdf')).toBe(false);
      expect(service.isImageFile('text/plain')).toBe(false);
    });

    it('should identify document files correctly', () => {
      expect(service.isDocumentFile('application/pdf')).toBe(true);
      expect(service.isDocumentFile('application/msword')).toBe(true);
      expect(service.isDocumentFile('text/plain')).toBe(true);
      expect(service.isDocumentFile('image/jpeg')).toBe(false);
      expect(service.isDocumentFile('image/png')).toBe(false);
    });

    it('should return allowed extensions correctly', () => {
      const extensions = service.getAllowedExtensions();
      expect(extensions).toContain('.jpg');
      expect(extensions).toContain('.png');
      expect(extensions).toContain('.gif');
      expect(extensions).toContain('.pdf');
      expect(extensions).toContain('.txt');
      expect(extensions).not.toContain('.exe');
      expect(extensions).not.toContain('.mp4');
    });
  });

  describe('error handling', () => {
    it('should handle validation errors gracefully', async () => {
      // Arrange - Create a file that will trigger content validation issues
      // Use a corrupted PDF that has correct header but invalid structure
      const corruptedPdfBuffer = Buffer.concat([
        Buffer.from('%PDF-1.4\n'), // Valid PDF header
        Buffer.from(Array(1000).fill(0)), // Invalid binary content
        // Missing %%EOF marker
      ]);

      const mockFile = createMockFile({
        originalname: 'corrupted.pdf',
        mimetype: 'application/pdf',
        size: corruptedPdfBuffer.length,
        buffer: corruptedPdfBuffer,
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      // Should contain PDF-specific validation error
      expect(result.errors).toEqual(
        expect.arrayContaining([
          expect.stringContaining('PDF file appears to be incomplete'),
        ]),
      );
    });

    it('should handle multiple validation errors', async () => {
      // Arrange - File with multiple issues
      const mockFile = createMockFile({
        originalname: 'malicious.exe', // Dangerous extension
        mimetype: 'application/octet-stream', // Disallowed MIME type
        size: 0, // Empty file
        buffer: Buffer.alloc(0), // Empty buffer
      });

      // Act
      const result = await service.validateFile(mockFile);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(1);
      expect(result.errors).toEqual(
        expect.arrayContaining([
          'File cannot be empty',
          'File type .exe is not allowed for security reasons',
          'File type application/octet-stream is not allowed',
        ]),
      );
    });
  });
});
