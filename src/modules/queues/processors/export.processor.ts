import { Processor, Process } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'bull';

import { ExportService } from '../services/export.service';
import { QUEUE_NAMES, JOB_TYPES } from '../constants/queue.constants';
import type { ExportJobData, JobResult } from '../interfaces';

/**
 * Export processor for handling data export jobs
 *
 * Processes:
 * - Task exports to CSV
 * - Task exports to PDF
 * - Project reports
 * - User activity exports
 */
@Processor(QUEUE_NAMES.EXPORT)
@Injectable()
export class ExportProcessor {
  private readonly logger = new Logger(ExportProcessor.name);

  constructor(private readonly exportService: ExportService) {}

  /**
   * Process task export to CSV
   */
  @Process(JOB_TYPES.EXPORT_TASKS_CSV)
  async exportTasksToCSV(job: Job<ExportJobData>): Promise<JobResult> {
    const { userId, filters } = job.data;

    try {
      this.logger.log(`Processing CSV export for user ${userId}`);

      const result = await this.exportService.exportTasksToCSV(userId, filters);

      this.logger.log(`CSV export completed: ${result.filename}`);

      return {
        success: true,
        message: `Tasks exported to ${result.filename}`,
        data: {
          filename: result.filename,
          filepath: result.filepath,
          format: 'csv',
        },
      };
    } catch (error) {
      this.logger.error(
        `Failed to export tasks to CSV for user ${userId}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Export failed',
      };
    }
  }

  /**
   * Process task export to PDF
   */
  @Process(JOB_TYPES.EXPORT_TASKS_PDF)
  async exportTasksToPDF(job: Job<ExportJobData>): Promise<JobResult> {
    const { userId, filters } = job.data;

    try {
      this.logger.log(`Processing PDF export for user ${userId}`);

      // Convert date strings back to Date objects if they exist
      const processedFilters = filters
        ? {
            ...filters,
            dateRange: filters.dateRange
              ? {
                  start: new Date(filters.dateRange.start),
                  end: new Date(filters.dateRange.end),
                }
              : undefined,
          }
        : undefined;

      const result = await this.exportService.exportTasksToPDF(
        userId,
        processedFilters,
      );

      this.logger.log(`PDF export completed: ${result.filename}`);

      return {
        success: true,
        message: `Tasks exported to ${result.filename}`,
        data: {
          filename: result.filename,
          filepath: result.filepath,
          format: 'pdf',
        },
      };
    } catch (error) {
      this.logger.error(
        `Failed to export tasks to PDF for user ${userId}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Export failed',
      };
    }
  }

  /**
   * Process project report export
   */
  @Process(JOB_TYPES.EXPORT_PROJECT_REPORT)
  async exportProjectReport(job: Job<ExportJobData>): Promise<JobResult> {
    const { userId, filters, format = 'csv' } = job.data;

    try {
      if (!filters?.projectId) {
        throw new Error('Project ID is required for project report export');
      }

      this.logger.log(
        `Processing project report export for project ${filters.projectId} in ${format} format`,
      );

      const result = await this.exportService.exportProjectReport(
        filters.projectId,
        userId,
        format,
      );

      this.logger.log(`Project report export completed: ${result.filename}`);

      return {
        success: true,
        message: `Project report exported to ${result.filename}`,
        data: {
          filename: result.filename,
          filepath: result.filepath,
          format,
          projectId: filters.projectId,
        },
      };
    } catch (error) {
      this.logger.error(
        `Failed to export project report for user ${userId}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Export failed',
      };
    }
  }

  /**
   * Clean up old export files periodically
   */
  @Process('cleanup-exports')
  async cleanupExports(): Promise<JobResult> {
    try {
      this.logger.log('Cleaning up old export files');

      await this.exportService.cleanupOldExports();

      return {
        success: true,
        message: 'Old export files cleaned up successfully',
      };
    } catch (error) {
      this.logger.error(
        'Failed to cleanup old export files',
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Cleanup failed',
      };
    }
  }
}
