/**
 * Export format constants and enums
 */

/**
 * Supported export formats for task data
 */
export enum ExportFormat {
  CSV = 'csv',
  PDF = 'pdf',
}

/**
 * Export format values as array for validation
 */
export const EXPORT_FORMATS = Object.values(ExportFormat);

/**
 * MIME types for export formats
 */
export const EXPORT_MIME_TYPES = {
  [ExportFormat.CSV]: 'text/csv',
  [ExportFormat.PDF]: 'application/pdf',
} as const;

/**
 * File extensions for export formats
 */
export const EXPORT_FILE_EXTENSIONS = {
  [ExportFormat.CSV]: '.csv',
  [ExportFormat.PDF]: '.pdf',
} as const;

/**
 * Type-safe helper function to get MIME type for a given export format
 *
 * This function provides compile-time type safety by ensuring all ExportFormat
 * values are handled exhaustively, preventing index signature errors.
 *
 * @param format - The export format enum value
 * @returns The corresponding MIME type string
 * @throws Error if an unsupported format is provided (shouldn't happen with proper typing)
 */
export const getExportMimeType = (format: ExportFormat): string => {
  switch (format) {
    case ExportFormat.CSV:
      return EXPORT_MIME_TYPES[ExportFormat.CSV];
    case ExportFormat.PDF:
      return EXPORT_MIME_TYPES[ExportFormat.PDF];
    default:
      // TypeScript will ensure this case is never reached due to exhaustive checking
      throw new Error(`Unsupported export format: ${format}`);
  }
};

/**
 * Type-safe helper function to get file extension for a given export format
 *
 * @param format - The export format enum value
 * @returns The corresponding file extension string (including the dot)
 * @throws Error if an unsupported format is provided (shouldn't happen with proper typing)
 */
export const getExportFileExtension = (format: ExportFormat): string => {
  switch (format) {
    case ExportFormat.CSV:
      return EXPORT_FILE_EXTENSIONS[ExportFormat.CSV];
    case ExportFormat.PDF:
      return EXPORT_FILE_EXTENSIONS[ExportFormat.PDF];
    default:
      // TypeScript will ensure this case is never reached due to exhaustive checking
      throw new Error(`Unsupported export format: ${format}`);
  }
};
