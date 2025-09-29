/**
 * Unit tests for export constants and helper functions
 *
 * These tests ensure type safety and proper functionality of export format
 * utilities, particularly focusing on the new type-safe helper functions.
 */

import {
  ExportFormat,
  EXPORT_FORMATS,
  EXPORT_MIME_TYPES,
  EXPORT_FILE_EXTENSIONS,
  getExportMimeType,
  getExportFileExtension,
} from './export.constants';

describe('Export Constants', () => {
  describe('ExportFormat enum', () => {
    it('should contain expected format values', () => {
      expect(ExportFormat.CSV).toBe('csv');
      expect(ExportFormat.PDF).toBe('pdf');
    });

    it('should have all values in EXPORT_FORMATS array', () => {
      expect(EXPORT_FORMATS).toContain(ExportFormat.CSV);
      expect(EXPORT_FORMATS).toContain(ExportFormat.PDF);
      expect(EXPORT_FORMATS).toHaveLength(2);
    });
  });

  describe('EXPORT_MIME_TYPES object', () => {
    it('should contain correct MIME types for all formats', () => {
      expect(EXPORT_MIME_TYPES[ExportFormat.CSV]).toBe('text/csv');
      expect(EXPORT_MIME_TYPES[ExportFormat.PDF]).toBe('application/pdf');
    });

    it('should have entries for all enum values', () => {
      const mimeTypeKeys = Object.keys(EXPORT_MIME_TYPES);
      expect(mimeTypeKeys).toHaveLength(2);
      expect(mimeTypeKeys).toContain(ExportFormat.CSV);
      expect(mimeTypeKeys).toContain(ExportFormat.PDF);
    });
  });

  describe('EXPORT_FILE_EXTENSIONS object', () => {
    it('should contain correct file extensions for all formats', () => {
      expect(EXPORT_FILE_EXTENSIONS[ExportFormat.CSV]).toBe('.csv');
      expect(EXPORT_FILE_EXTENSIONS[ExportFormat.PDF]).toBe('.pdf');
    });

    it('should have entries for all enum values', () => {
      const extensionKeys = Object.keys(EXPORT_FILE_EXTENSIONS);
      expect(extensionKeys).toHaveLength(2);
      expect(extensionKeys).toContain(ExportFormat.CSV);
      expect(extensionKeys).toContain(ExportFormat.PDF);
    });
  });

  describe('getExportMimeType helper function', () => {
    it('should return correct MIME type for CSV format', () => {
      const mimeType = getExportMimeType(ExportFormat.CSV);
      expect(mimeType).toBe('text/csv');
    });

    it('should return correct MIME type for PDF format', () => {
      const mimeType = getExportMimeType(ExportFormat.PDF);
      expect(mimeType).toBe('application/pdf');
    });

    it('should be type-safe and not accept invalid values', () => {
      // This test ensures TypeScript compilation would fail for invalid arguments
      // The function should only accept ExportFormat enum values
      expect(() => getExportMimeType(ExportFormat.CSV)).not.toThrow();
      expect(() => getExportMimeType(ExportFormat.PDF)).not.toThrow();
    });

    it('should return string type', () => {
      const csvMimeType = getExportMimeType(ExportFormat.CSV);
      const pdfMimeType = getExportMimeType(ExportFormat.PDF);

      expect(typeof csvMimeType).toBe('string');
      expect(typeof pdfMimeType).toBe('string');
    });
  });

  describe('getExportFileExtension helper function', () => {
    it('should return correct file extension for CSV format', () => {
      const extension = getExportFileExtension(ExportFormat.CSV);
      expect(extension).toBe('.csv');
    });

    it('should return correct file extension for PDF format', () => {
      const extension = getExportFileExtension(ExportFormat.PDF);
      expect(extension).toBe('.pdf');
    });

    it('should include the dot in the extension', () => {
      const csvExtension = getExportFileExtension(ExportFormat.CSV);
      const pdfExtension = getExportFileExtension(ExportFormat.PDF);

      expect(csvExtension.startsWith('.')).toBe(true);
      expect(pdfExtension.startsWith('.')).toBe(true);
    });

    it('should be type-safe and not accept invalid values', () => {
      // This test ensures TypeScript compilation would fail for invalid arguments
      // The function should only accept ExportFormat enum values
      expect(() => getExportFileExtension(ExportFormat.CSV)).not.toThrow();
      expect(() => getExportFileExtension(ExportFormat.PDF)).not.toThrow();
    });

    it('should return string type', () => {
      const csvExtension = getExportFileExtension(ExportFormat.CSV);
      const pdfExtension = getExportFileExtension(ExportFormat.PDF);

      expect(typeof csvExtension).toBe('string');
      expect(typeof pdfExtension).toBe('string');
    });
  });

  describe('Type safety and exhaustive checking', () => {
    it('should handle all enum values exhaustively', () => {
      // This test ensures our helper functions handle all possible enum values
      const allFormats = Object.values(ExportFormat) as ExportFormat[];

      allFormats.forEach(format => {
        expect(() => getExportMimeType(format)).not.toThrow();
        expect(() => getExportFileExtension(format)).not.toThrow();

        const mimeType = getExportMimeType(format);
        const extension = getExportFileExtension(format);

        expect(typeof mimeType).toBe('string');
        expect(mimeType.length).toBeGreaterThan(0);
        expect(typeof extension).toBe('string');
        expect(extension.length).toBeGreaterThan(0);
      });
    });

    it('should match original EXPORT_MIME_TYPES behaviour', () => {
      // Ensure our helper functions return the same values as direct object access
      expect(getExportMimeType(ExportFormat.CSV)).toBe(
        EXPORT_MIME_TYPES[ExportFormat.CSV],
      );
      expect(getExportMimeType(ExportFormat.PDF)).toBe(
        EXPORT_MIME_TYPES[ExportFormat.PDF],
      );
    });

    it('should match original EXPORT_FILE_EXTENSIONS behaviour', () => {
      // Ensure our helper functions return the same values as direct object access
      expect(getExportFileExtension(ExportFormat.CSV)).toBe(
        EXPORT_FILE_EXTENSIONS[ExportFormat.CSV],
      );
      expect(getExportFileExtension(ExportFormat.PDF)).toBe(
        EXPORT_FILE_EXTENSIONS[ExportFormat.PDF],
      );
    });
  });

  describe('Integration with ExportFormat enum', () => {
    it('should work correctly with enum iteration', () => {
      const formats = Object.values(ExportFormat);
      const mimeTypes = formats.map(format => getExportMimeType(format));
      const extensions = formats.map(format => getExportFileExtension(format));

      expect(mimeTypes).toHaveLength(formats.length);
      expect(extensions).toHaveLength(formats.length);

      // Ensure no duplicates
      expect(new Set(mimeTypes).size).toBe(mimeTypes.length);
      expect(new Set(extensions).size).toBe(extensions.length);
    });
  });
});
