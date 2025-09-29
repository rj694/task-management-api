import { Test, TestingModule } from '@nestjs/testing';
import { Job, Queue } from 'bull';
import { ExportProcessor } from './export.processor';
import { ExportService } from '../services/export.service';
import type { ExportJobData } from '../interfaces';
import type { TaskStatus } from '@prisma/client';

// Type for export result with format information
interface ExportResultWithFormat {
  filepath: string;
  filename: string;
  format?: string;
}

// Mock export result data
const mockExportResult = {
  filename: 'tasks-export-2024-01-01.csv',
  filepath: '/exports/tasks-export-2024-01-01.csv',
  size: 2048,
  recordCount: 15,
};

const mockPdfExportResult = {
  filename: 'tasks-export-2024-01-01.pdf',
  filepath: '/exports/tasks-export-2024-01-01.pdf',
  size: 4096,
  recordCount: 15,
};

const mockProjectReportResult = {
  filename: 'project-report-2024-01-01.csv',
  filepath: '/exports/project-report-2024-01-01.csv',
  size: 1024,
  recordCount: 8,
};

// Mock job data
const mockExportJobData: ExportJobData = {
  userId: 'user-123',
  timestamp: new Date('2024-01-01T10:00:00Z'),
  exportType: 'tasks',
  format: 'csv',
  filters: {
    projectId: 'project-456',
    status: ['TODO' as TaskStatus, 'IN_PROGRESS' as TaskStatus],
    dateRange: {
      start: new Date('2024-01-01T00:00:00Z'),
      end: new Date('2024-01-31T23:59:59Z'),
    },
  },
};

const mockProjectReportJobData: ExportJobData = {
  userId: 'user-123',
  timestamp: new Date('2024-01-01T10:00:00Z'),
  exportType: 'project-report',
  format: 'csv',
  filters: {
    projectId: 'project-456',
  },
};

// Helper function to create complete Bull Job mock objects
const createMockJob = (
  data: ExportJobData,
  overrides: Partial<Job> = {},
): Job<ExportJobData> => {
  const defaultJob: Job<ExportJobData> = {
    id: 'export-job-123',
    data,
    opts: {
      priority: 0,
      delay: 0,
      attempts: 1,
      repeat: null,
      backoff: 0,
      lifo: false,
    },
    progress: jest.fn(),
    log: jest.fn(),
    getState: jest.fn().mockReturnValue('completed'),
    update: jest.fn(),
    remove: jest.fn(),
    retry: jest.fn(),
    discard: jest.fn(),
    promote: jest.fn(),
    finished: jest.fn(),
    moveToCompleted: jest.fn(),
    moveToFailed: jest.fn(),
    timestamp: Date.now(),
    attemptsMade: 0,
    processedOn: Date.now(),
    finishedOn: null,
    failedReason: null,
    stacktrace: null,
    returnvalue: null,
    queue: {} as Queue,
    isCompleted: jest.fn().mockReturnValue(false),
    isFailed: jest.fn().mockReturnValue(false),
    isDelayed: jest.fn().mockReturnValue(false),
    isActive: jest.fn().mockReturnValue(true),
    isWaiting: jest.fn().mockReturnValue(false),
    isPaused: jest.fn().mockReturnValue(false),
    isStuck: jest.fn().mockReturnValue(false),
    toJSON: jest.fn().mockReturnValue({}),
    lockKey: jest.fn().mockReturnValue('lock-key'),
    releaseLock: jest.fn(),
    takeLock: jest.fn(),
    extendLock: jest.fn(),
    ...overrides,
  } as Job<ExportJobData>;

  return defaultJob;
};

describe('ExportProcessor', () => {
  let processor: ExportProcessor;
  let exportService: jest.Mocked<ExportService>;

  beforeEach(async () => {
    const mockExportService = {
      exportTasksToCSV: jest.fn(),
      exportTasksToPDF: jest.fn(),
      exportProjectReport: jest.fn(),
      cleanupOldExports: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExportProcessor,
        {
          provide: ExportService,
          useValue: mockExportService,
        },
      ],
    }).compile();

    processor = module.get<ExportProcessor>(ExportProcessor);
    exportService = module.get(ExportService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('exportTasksToCSV', () => {
    it('should successfully export tasks to CSV', async () => {
      // Setup
      const job = createMockJob(mockExportJobData);
      exportService.exportTasksToCSV.mockResolvedValue(mockExportResult);

      // Execute
      const result = await processor.exportTasksToCSV(job);

      // Verify
      expect(exportService.exportTasksToCSV).toHaveBeenCalledWith(
        'user-123',
        mockExportJobData.filters,
      );
      expect(result).toEqual({
        success: true,
        message: 'Tasks exported to tasks-export-2024-01-01.csv',
        data: {
          filename: 'tasks-export-2024-01-01.csv',
          filepath: '/exports/tasks-export-2024-01-01.csv',
          format: 'csv',
        },
      });
    });

    it('should handle export service errors gracefully', async () => {
      // Setup
      const job = createMockJob(mockExportJobData);
      const error = new Error('Failed to access database');
      exportService.exportTasksToCSV.mockRejectedValue(error);

      // Execute
      const result = await processor.exportTasksToCSV(job);

      // Verify
      expect(result).toEqual({
        success: false,
        error: 'Failed to access database',
      });
    });

    it('should handle non-Error exceptions', async () => {
      // Setup
      const job = createMockJob(mockExportJobData);
      exportService.exportTasksToCSV.mockRejectedValue('String error');

      // Execute
      const result = await processor.exportTasksToCSV(job);

      // Verify
      expect(result).toEqual({
        success: false,
        error: 'Export failed',
      });
    });

    it('should export without filters when none provided', async () => {
      // Setup
      const jobDataWithoutFilters: ExportJobData = {
        ...mockExportJobData,
        filters: undefined,
      };
      const job = createMockJob(jobDataWithoutFilters);
      exportService.exportTasksToCSV.mockResolvedValue(mockExportResult);

      // Execute
      const result = await processor.exportTasksToCSV(job);

      // Verify
      expect(exportService.exportTasksToCSV).toHaveBeenCalledWith(
        'user-123',
        undefined,
      );
      expect(result.success).toBe(true);
    });
  });

  describe('exportTasksToPDF', () => {
    it('should successfully export tasks to PDF', async () => {
      // Setup
      const pdfJobData: ExportJobData = {
        ...mockExportJobData,
        format: 'pdf',
      };
      const job = createMockJob(pdfJobData);
      exportService.exportTasksToPDF.mockResolvedValue(mockPdfExportResult);

      // Execute
      const result = await processor.exportTasksToPDF(job);

      // Verify
      expect(exportService.exportTasksToPDF).toHaveBeenCalledWith('user-123', {
        ...pdfJobData.filters,
        dateRange: {
          start: new Date('2024-01-01T00:00:00Z'),
          end: new Date('2024-01-31T23:59:59Z'),
        },
      });
      expect(result).toEqual({
        success: true,
        message: 'Tasks exported to tasks-export-2024-01-01.pdf',
        data: {
          filename: 'tasks-export-2024-01-01.pdf',
          filepath: '/exports/tasks-export-2024-01-01.pdf',
          format: 'pdf',
        },
      });
    });

    it('should handle date string conversion for PDF export', async () => {
      // Setup - simulate dates that have been serialised to strings
      const jobDataWithStringDates: ExportJobData = {
        ...mockExportJobData,
        format: 'pdf',
        filters: {
          ...mockExportJobData.filters,
          dateRange: {
            start: '2024-01-01T00:00:00Z' as unknown as Date,
            end: '2024-01-31T23:59:59Z' as unknown as Date,
          },
        },
      };
      const job = createMockJob(jobDataWithStringDates);
      exportService.exportTasksToPDF.mockResolvedValue(mockPdfExportResult);

      // Execute
      const result = await processor.exportTasksToPDF(job);

      // Verify date conversion
      expect(exportService.exportTasksToPDF).toHaveBeenCalledWith('user-123', {
        ...jobDataWithStringDates.filters,
        dateRange: {
          start: new Date('2024-01-01T00:00:00Z'),
          end: new Date('2024-01-31T23:59:59Z'),
        },
      });
      expect(result.success).toBe(true);
    });

    it('should handle filters without date range', async () => {
      // Setup
      const jobDataWithoutDateRange: ExportJobData = {
        ...mockExportJobData,
        format: 'pdf',
        filters: {
          projectId: 'project-456',
          status: ['TODO' as TaskStatus],
        },
      };
      const job = createMockJob(jobDataWithoutDateRange);
      exportService.exportTasksToPDF.mockResolvedValue(mockPdfExportResult);

      // Execute
      const result = await processor.exportTasksToPDF(job);

      // Verify
      expect(exportService.exportTasksToPDF).toHaveBeenCalledWith('user-123', {
        projectId: 'project-456',
        status: ['TODO'],
        dateRange: undefined,
      });
      expect(result.success).toBe(true);
    });

    it('should handle export service errors for PDF export', async () => {
      // Setup
      const job = createMockJob({ ...mockExportJobData, format: 'pdf' });
      const error = new Error('PDF generation failed');
      exportService.exportTasksToPDF.mockRejectedValue(error);

      // Execute
      const result = await processor.exportTasksToPDF(job);

      // Verify
      expect(result).toEqual({
        success: false,
        error: 'PDF generation failed',
      });
    });
  });

  describe('exportProjectReport', () => {
    it('should successfully export project report', async () => {
      // Setup
      const job = createMockJob(mockProjectReportJobData);
      exportService.exportProjectReport.mockResolvedValue(
        mockProjectReportResult,
      );

      // Execute
      const result = await processor.exportProjectReport(job);

      // Verify
      expect(exportService.exportProjectReport).toHaveBeenCalledWith(
        'project-456',
        'user-123',
        'csv',
      );
      expect(result).toEqual({
        success: true,
        message: 'Project report exported to project-report-2024-01-01.csv',
        data: {
          filename: 'project-report-2024-01-01.csv',
          filepath: '/exports/project-report-2024-01-01.csv',
          format: 'csv',
          projectId: 'project-456',
        },
      });
    });

    it('should export project report in PDF format', async () => {
      // Setup
      const pdfReportJobData: ExportJobData = {
        ...mockProjectReportJobData,
        format: 'pdf',
      };
      const job = createMockJob(pdfReportJobData);
      const pdfReportResult = {
        ...mockProjectReportResult,
        filename: 'project-report-2024-01-01.pdf',
        filepath: '/exports/project-report-2024-01-01.pdf',
      };
      exportService.exportProjectReport.mockResolvedValue(pdfReportResult);

      // Execute
      const result = await processor.exportProjectReport(job);

      // Verify
      expect(exportService.exportProjectReport).toHaveBeenCalledWith(
        'project-456',
        'user-123',
        'pdf',
      );
      expect(result.success).toBe(true);
      expect((result.data as ExportResultWithFormat)?.format).toBe('pdf');
    });

    it('should default to CSV format when none specified', async () => {
      // Setup
      const jobDataWithoutFormat: Omit<ExportJobData, 'format'> = {
        userId: mockProjectReportJobData.userId,
        timestamp: mockProjectReportJobData.timestamp,
        exportType: mockProjectReportJobData.exportType,
        filters: mockProjectReportJobData.filters,
      };
      const job = createMockJob(jobDataWithoutFormat as ExportJobData);
      exportService.exportProjectReport.mockResolvedValue(
        mockProjectReportResult,
      );

      // Execute
      const result = await processor.exportProjectReport(job);

      // Verify
      expect(exportService.exportProjectReport).toHaveBeenCalledWith(
        'project-456',
        'user-123',
        'csv',
      );
      expect(result.success).toBe(true);
    });

    it('should throw error when project ID is missing', async () => {
      // Setup
      const jobDataWithoutProjectId: ExportJobData = {
        ...mockProjectReportJobData,
        filters: {},
      };
      const job = createMockJob(jobDataWithoutProjectId);

      // Execute
      const result = await processor.exportProjectReport(job);

      // Verify
      expect(exportService.exportProjectReport).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: false,
        error: 'Project ID is required for project report export',
      });
    });

    it('should handle export service errors for project reports', async () => {
      // Setup
      const job = createMockJob(mockProjectReportJobData);
      const error = new Error('Project not found');
      exportService.exportProjectReport.mockRejectedValue(error);

      // Execute
      const result = await processor.exportProjectReport(job);

      // Verify
      expect(result).toEqual({
        success: false,
        error: 'Project not found',
      });
    });
  });

  describe('cleanupExports', () => {
    it('should successfully cleanup old export files', async () => {
      // Setup
      exportService.cleanupOldExports.mockResolvedValue(undefined);

      // Execute
      const result = await processor.cleanupExports();

      // Verify
      expect(exportService.cleanupOldExports).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        success: true,
        message: 'Old export files cleaned up successfully',
      });
    });

    it('should handle cleanup errors gracefully', async () => {
      // Setup
      exportService.cleanupOldExports.mockRejectedValue(
        new Error('Failed to delete file'),
      );

      // Execute
      const result = await processor.cleanupExports();

      // Verify
      expect(result).toEqual({
        success: false,
        error: 'Failed to delete file',
      });
    });

    it('should handle non-Error cleanup exceptions', async () => {
      // Setup
      exportService.cleanupOldExports.mockRejectedValue('Unknown error');

      // Execute
      const result = await processor.cleanupExports();

      // Verify
      expect(result).toEqual({
        success: false,
        error: 'Cleanup failed',
      });
    });
  });

  describe('logger integration', () => {
    it('should log start and completion for CSV export', async () => {
      // Setup
      const job = createMockJob(mockExportJobData);
      exportService.exportTasksToCSV.mockResolvedValue(mockExportResult);
      const loggerSpy = jest.spyOn(processor['logger'], 'log');

      // Execute
      await processor.exportTasksToCSV(job);

      // Verify
      expect(loggerSpy).toHaveBeenCalledWith(
        'Processing CSV export for user user-123',
      );
      expect(loggerSpy).toHaveBeenCalledWith(
        'CSV export completed: tasks-export-2024-01-01.csv',
      );

      loggerSpy.mockRestore();
    });

    it('should log errors for failed exports', async () => {
      // Setup
      const job = createMockJob(mockExportJobData);
      const error = new Error('Database connection failed');
      error.stack = 'Error stack trace';
      exportService.exportTasksToCSV.mockRejectedValue(error);
      const loggerSpy = jest.spyOn(processor['logger'], 'error');

      // Execute
      await processor.exportTasksToCSV(job);

      // Verify
      expect(loggerSpy).toHaveBeenCalledWith(
        'Failed to export tasks to CSV for user user-123',
        'Error stack trace',
      );

      loggerSpy.mockRestore();
    });

    it('should log cleanup operations', async () => {
      // Setup
      exportService.cleanupOldExports.mockResolvedValue(undefined);
      const loggerSpy = jest.spyOn(processor['logger'], 'log');

      // Execute
      await processor.cleanupExports();

      // Verify
      expect(loggerSpy).toHaveBeenCalledWith('Cleaning up old export files');

      loggerSpy.mockRestore();
    });
  });

  describe('edge cases', () => {
    it('should handle empty user ID', async () => {
      // Setup
      const jobDataWithEmptyUserId: ExportJobData = {
        ...mockExportJobData,
        userId: '',
        filters: undefined, // No filters for this test
      };
      const job = createMockJob(jobDataWithEmptyUserId);
      exportService.exportTasksToCSV.mockResolvedValue(mockExportResult);

      // Execute
      const result = await processor.exportTasksToCSV(job);

      // Verify
      expect(exportService.exportTasksToCSV).toHaveBeenCalledWith(
        '',
        undefined,
      );
      expect(result.success).toBe(true);
    });

    it('should handle complex filter combinations', async () => {
      // Setup
      const complexFilters: ExportJobData = {
        ...mockExportJobData,
        filters: {
          projectId: 'project-456',
          status: [
            'TODO' as TaskStatus,
            'IN_PROGRESS' as TaskStatus,
            'COMPLETED' as TaskStatus,
          ],
          dateRange: {
            start: new Date('2024-01-01T00:00:00Z'),
            end: new Date('2024-12-31T23:59:59Z'),
          },
        },
      };
      const job = createMockJob(complexFilters);
      exportService.exportTasksToCSV.mockResolvedValue(mockExportResult);

      // Execute
      const result = await processor.exportTasksToCSV(job);

      // Verify
      expect(exportService.exportTasksToCSV).toHaveBeenCalledWith(
        'user-123',
        complexFilters.filters,
      );
      expect(result.success).toBe(true);
    });
  });
});
