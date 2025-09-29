import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@database';
import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import type {
  Prisma,
  Project,
  Task,
  User,
  ProjectMember,
  TaskTag,
  Tag,
  TaskStatus,
} from '@prisma/client';

interface ProjectStats {
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  todoTasks: number;
  overdueTasks: number;
  completionRate: number;
}

interface ProjectWithRelations extends Project {
  tasks: Array<
    Task & {
      assignee: User | null;
      creator: User;
      tags: Array<TaskTag & { tag: Tag }>;
    }
  >;
  members: Array<
    ProjectMember & {
      user: User;
    }
  >;
}

/**
 * Export service for generating CSV and PDF exports
 *
 * Features:
 * - Task export to CSV and PDF
 * - Project reports in CSV and PDF
 * - Professional PDF generation with PDFKit
 * - Temporary file management and cleanup
 */
@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);
  private readonly exportDir = path.join(process.cwd(), 'exports');

  constructor(private readonly prisma: PrismaService) {
    // Ensure export directory exists
    void this.ensureExportDirectory();
  }

  /**
   * Ensure the export directory exists
   */
  private async ensureExportDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.exportDir, { recursive: true });
    } catch (error) {
      // Log as warn instead of error to reduce noise in test environments
      // Only log as error if this is not a test environment (Jest sets JEST_WORKER_ID)
      if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) {
        this.logger.warn(
          'Failed to create export directory in test environment',
        );
      } else {
        this.logger.error('Failed to create export directory', error);
      }
    }
  }

  /**
   * Exports tasks to CSV format for the specified user
   *
   * Generates a comma-separated values file containing task data that the user
   * has access to through project membership. The export includes task details,
   * project information, assignee data, and related tags.
   *
   * @param userId - The ID of the user requesting the export
   * @param filters - Optional filters to limit the exported tasks
   * @param filters.projectId - Export tasks only from this project
   * @param filters.status - Export tasks with these statuses only
   * @param filters.dateRange - Export tasks created within this date range
   * @returns Promise resolving to the file path and filename of the generated CSV
   *
   * @throws {Error} When database access fails or file creation fails
   *
   * @example
   * ```typescript
   * const result = await exportService.exportTasksToCSV(
   *   'user-123',
   *   {
   *     projectId: 'project-456',
   *     status: ['TODO', 'IN_PROGRESS']
   *   }
   * );
   * console.log(`CSV exported to: ${result.filepath}`);
   * ```
   */
  async exportTasksToCSV(
    userId: string,
    filters?: {
      projectId?: string;
      status?: TaskStatus[];
      dateRange?: {
        start: Date;
        end: Date;
      };
    },
  ): Promise<{ filepath: string; filename: string }> {
    try {
      this.logger.log(`Exporting tasks to CSV for user ${userId}`);

      // Build query conditions
      const whereClause: Prisma.TaskWhereInput = {
        project: {
          members: {
            some: {
              user_id: userId,
            },
          },
        },
      };

      if (filters?.projectId) {
        whereClause.project_id = filters.projectId;
      }

      if (filters?.status && filters.status.length > 0) {
        whereClause.status = {
          in: filters.status,
        };
      }

      if (filters?.dateRange) {
        whereClause.created_at = {
          gte: filters.dateRange.start,
          lte: filters.dateRange.end,
        };
      }

      // Fetch tasks with related data
      const tasks = await this.prisma.task.findMany({
        where: whereClause,
        include: {
          project: {
            select: {
              name: true,
            },
          },
          assignee: {
            select: {
              email: true,
              first_name: true,
              last_name: true,
            },
          },
          creator: {
            select: {
              email: true,
            },
          },
          tags: {
            include: {
              tag: true,
            },
          },
        },
        orderBy: [{ project_id: 'asc' }, { created_at: 'desc' }],
      });

      // Generate CSV content
      const csvHeaders = [
        'ID',
        'Title',
        'Description',
        'Status',
        'Priority',
        'Project',
        'Assignee',
        'Creator',
        'Due Date',
        'Completed At',
        'Created At',
        'Updated At',
        'Tags',
      ];

      const csvRows = tasks.map(task => [
        task.id,
        this.escapeCSV(task.title),
        this.escapeCSV(task.description || ''),
        task.status,
        task.priority,
        this.escapeCSV(task.project.name),
        task.assignee
          ? `${task.assignee.first_name || ''} ${task.assignee.last_name || ''} (${task.assignee.email})`
          : '',
        task.creator.email,
        task.due_date ? task.due_date.toISOString() : '',
        task.completed_at ? task.completed_at.toISOString() : '',
        task.created_at.toISOString(),
        task.updated_at.toISOString(),
        task.tags.map(t => t.tag.name).join(', '),
      ]);

      // Create CSV content
      const csvContent = [
        csvHeaders.join(','),
        ...csvRows.map(row => row.join(',')),
      ].join('\n');

      // Generate filename with timestamp
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `tasks-export-${timestamp}.csv`;
      const filepath = path.join(this.exportDir, filename);

      // Write to file
      await fs.writeFile(filepath, csvContent, 'utf-8');

      this.logger.log(`Tasks exported successfully to ${filename}`);

      return { filepath, filename };
    } catch (error) {
      this.logger.error('Failed to export tasks to CSV', error);
      throw error;
    }
  }

  /**
   * Exports tasks to PDF format for the specified user
   *
   * Creates a professionally formatted PDF document containing task data that
   * the user has access to through project membership. The PDF includes proper
   * headers, task tables, and professional styling using PDFKit.
   *
   * @param userId - The ID of the user requesting the export
   * @param filters - Optional filters to limit the exported tasks
   * @param filters.projectId - Export tasks only from this project
   * @param filters.status - Export tasks with these statuses only
   * @param filters.dateRange - Export tasks created within this date range
   * @returns Promise resolving to the file path and filename of the generated PDF
   *
   * @throws {Error} When database access fails or PDF generation fails
   *
   * @example
   * ```typescript
   * const result = await exportService.exportTasksToPDF(
   *   'user-123',
   *   {
   *     projectId: 'project-456',
   *     status: ['COMPLETED']
   *   }
   * );
   * console.log(`PDF exported to: ${result.filepath}`);
   * ```
   */
  async exportTasksToPDF(
    userId: string,
    filters?: {
      projectId?: string;
      status?: TaskStatus[];
      dateRange?: {
        start: Date;
        end: Date;
      };
    },
  ): Promise<{ filepath: string; filename: string }> {
    try {
      this.logger.log(`Exporting tasks to PDF for user ${userId}`);

      // Build query conditions
      const whereClause: Prisma.TaskWhereInput = {
        project: {
          members: {
            some: {
              user_id: userId,
            },
          },
        },
      };

      if (filters?.projectId) {
        whereClause.project_id = filters.projectId;
      }

      if (filters?.status && filters.status.length > 0) {
        whereClause.status = {
          in: filters.status,
        };
      }

      if (filters?.dateRange) {
        whereClause.created_at = {
          gte: filters.dateRange.start,
          lte: filters.dateRange.end,
        };
      }

      // Fetch tasks with related data
      const tasks = await this.prisma.task.findMany({
        where: whereClause,
        include: {
          project: {
            select: {
              name: true,
            },
          },
          assignee: {
            select: {
              email: true,
              first_name: true,
              last_name: true,
            },
          },
          creator: {
            select: {
              email: true,
              first_name: true,
              last_name: true,
            },
          },
          tags: {
            include: {
              tag: true,
            },
          },
        },
        orderBy: [{ project_id: 'asc' }, { created_at: 'desc' }],
      });

      // Generate PDF
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `tasks-export-${timestamp}.pdf`;
      const filepath = path.join(this.exportDir, filename);

      await this.generateTasksPDF(filepath, tasks, filters);

      this.logger.log(`Tasks exported successfully to PDF: ${filename}`);

      return { filepath, filename };
    } catch (error) {
      this.logger.error('Failed to export tasks to PDF', error);
      throw error;
    }
  }

  /**
   * Generate PDF document for tasks
   */
  private async generateTasksPDF(
    filepath: string,
    tasks: Array<
      Task & {
        project: { name: string };
        assignee: Pick<User, 'email' | 'first_name' | 'last_name'> | null;
        creator: Pick<User, 'email' | 'first_name' | 'last_name'>;
        tags: Array<TaskTag & { tag: Tag }>;
      }
    >,
    filters?: {
      projectId?: string;
      status?: TaskStatus[];
      dateRange?: {
        start: Date;
        end: Date;
      };
    },
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const stream = doc.pipe(fsSync.createWriteStream(filepath));

      // Header
      doc
        .fontSize(24)
        .font('Helvetica-Bold')
        .text('Task Export Report', { align: 'center' });
      doc.moveDown();

      // Metadata
      doc.fontSize(10).font('Helvetica');
      doc.text(`Generated: ${new Date().toLocaleString()}`, { align: 'right' });
      doc.text(`Total Tasks: ${tasks.length}`, { align: 'right' });

      if (filters) {
        doc.moveDown(0.5);
        doc.fontSize(12).font('Helvetica-Bold').text('Applied Filters:');
        doc.fontSize(10).font('Helvetica');

        if (filters.status) {
          doc.text(`Status: ${filters.status.join(', ')}`);
        }
        if (filters.dateRange) {
          doc.text(
            `Date Range: ${filters.dateRange.start.toLocaleDateString()} - ${filters.dateRange.end.toLocaleDateString()}`,
          );
        }
      }

      doc.moveDown();

      // Group tasks by project
      const tasksByProject = tasks.reduce(
        (acc, task) => {
          const projectName = task.project.name;
          if (!acc[projectName]) {
            acc[projectName] = [];
          }
          acc[projectName].push(task);
          return acc;
        },
        {} as Record<string, typeof tasks>,
      );

      // Render tasks by project
      Object.entries(tasksByProject).forEach(([projectName, projectTasks]) => {
        // Project header
        doc
          .fontSize(16)
          .font('Helvetica-Bold')
          .fillColor('#2563eb')
          .text(projectName);
        doc
          .fontSize(10)
          .font('Helvetica')
          .fillColor('#6b7280')
          .text(`${projectTasks.length} tasks`);
        doc.fillColor('#000000');
        doc.moveDown(0.5);

        // Tasks
        projectTasks.forEach(task => {
          // Task title and status
          const statusColor = this.getStatusColor(task.status);
          doc
            .fontSize(12)
            .font('Helvetica-Bold')
            .text(`• ${task.title}`, { continued: true })
            .fontSize(10)
            .font('Helvetica')
            .fillColor(statusColor)
            .text(`  [${task.status}]`);
          doc.fillColor('#000000');

          // Task details
          doc.fontSize(9).font('Helvetica');

          if (task.description) {
            doc.text(`  ${task.description}`, {
              width: 450,
              indent: 20,
            });
          }

          // Priority and assignee
          const assigneeName = task.assignee
            ? `${task.assignee.first_name || ''} ${task.assignee.last_name || ''}`.trim() ||
              task.assignee.email
            : 'Unassigned';
          doc.text(`  Priority: ${task.priority} | Assignee: ${assigneeName}`, {
            indent: 20,
          });

          // Due date
          if (task.due_date) {
            const dueDate = new Date(task.due_date);
            const isOverdue =
              dueDate < new Date() && task.status !== 'COMPLETED';
            doc
              .fillColor(isOverdue ? '#dc2626' : '#000000')
              .text(
                `  Due: ${dueDate.toLocaleDateString()}${isOverdue ? ' (OVERDUE)' : ''}`,
                { indent: 20 },
              );
            doc.fillColor('#000000');
          }

          // Tags
          if (task.tags.length > 0) {
            const tagNames = task.tags.map(t => t.tag.name).join(', ');
            doc.text(`  Tags: ${tagNames}`, { indent: 20 });
          }

          doc.moveDown(0.5);

          // Add page break if needed
          if (doc.y > 700) {
            doc.addPage();
          }
        });

        doc.moveDown();
      });

      // Statistics summary
      doc.addPage();
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .text('Summary Statistics', { align: 'center' });
      doc.moveDown();

      const stats = {
        total: tasks.length,
        byStatus: {
          TODO: tasks.filter(t => t.status === 'TODO').length,
          IN_PROGRESS: tasks.filter(t => t.status === 'IN_PROGRESS').length,
          IN_REVIEW: tasks.filter(t => t.status === 'IN_REVIEW').length,
          COMPLETED: tasks.filter(t => t.status === 'COMPLETED').length,
        },
        byPriority: {
          HIGH: tasks.filter(t => t.priority === 'HIGH').length,
          MEDIUM: tasks.filter(t => t.priority === 'MEDIUM').length,
          LOW: tasks.filter(t => t.priority === 'LOW').length,
        },
        overdue: tasks.filter(
          t =>
            t.due_date &&
            new Date(t.due_date) < new Date() &&
            t.status !== 'COMPLETED',
        ).length,
      };

      doc.fontSize(12).font('Helvetica');
      doc.text(`Total Tasks: ${stats.total}`);
      doc.moveDown();

      doc.font('Helvetica-Bold').text('By Status:');
      doc.font('Helvetica');
      Object.entries(stats.byStatus).forEach(([status, count]) => {
        const percentage =
          stats.total > 0 ? ((count / stats.total) * 100).toFixed(1) : 0;
        doc.text(`  ${status}: ${count} (${percentage}%)`);
      });
      doc.moveDown();

      doc.font('Helvetica-Bold').text('By Priority:');
      doc.font('Helvetica');
      Object.entries(stats.byPriority).forEach(([priority, count]) => {
        const percentage =
          stats.total > 0 ? ((count / stats.total) * 100).toFixed(1) : 0;
        doc.text(`  ${priority}: ${count} (${percentage}%)`);
      });
      doc.moveDown();

      doc
        .font('Helvetica-Bold')
        .fillColor(stats.overdue > 0 ? '#dc2626' : '#000000')
        .text(`Overdue Tasks: ${stats.overdue}`);
      doc.fillColor('#000000');

      // Footer
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#6b7280')
        .text('Generated by Task Management System', 50, 750, {
          align: 'center',
        });

      doc.end();

      stream.on('finish', resolve);
      stream.on('error', reject);
    });
  }

  /**
   * Get color for task status
   */
  private getStatusColor(status: TaskStatus): string {
    switch (status) {
      case 'COMPLETED':
        return '#10b981'; // green
      case 'IN_PROGRESS':
        return '#3b82f6'; // blue
      case 'IN_REVIEW':
        return '#f59e0b'; // amber
      case 'TODO':
      default:
        return '#6b7280'; // gray
    }
  }

  /**
   * Exports a comprehensive project report in the specified format
   *
   * Generates a detailed project report including project statistics, task breakdown,
   * member information, and performance metrics. The report includes completion rates,
   * task distribution by status, and member activity data.
   *
   * @param projectId - The ID of the project to generate a report for
   * @param userId - The ID of the user requesting the report (must be project member)
   * @param format - The output format ('csv' or 'pdf')
   * @returns Promise resolving to the file path and filename of the generated report
   *
   * @throws {Error} When user lacks project access, project not found, or generation fails
   *
   * @example
   * ```typescript
   * const report = await exportService.exportProjectReport(
   *   'project-123',
   *   'user-456',
   *   'pdf'
   * );
   * console.log(`Project report saved to: ${report.filepath}`);
   * ```
   */
  async exportProjectReport(
    projectId: string,
    userId: string,
    format: 'csv' | 'pdf',
  ): Promise<{ filepath: string; filename: string }> {
    try {
      this.logger.log(`Exporting project report for project ${projectId}`);

      // Verify user has access to project
      const member = await this.prisma.projectMember.findFirst({
        where: {
          project_id: projectId,
          user_id: userId,
        },
      });

      if (!member) {
        throw new Error('User does not have access to this project');
      }

      // Fetch project data with statistics
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        include: {
          tasks: {
            include: {
              assignee: true,
              creator: true,
              tags: {
                include: {
                  tag: true,
                },
              },
            },
          },
          members: {
            include: {
              user: true,
            },
          },
        },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // Calculate statistics
      const stats = {
        totalTasks: project.tasks.length,
        completedTasks: project.tasks.filter(t => t.status === 'COMPLETED')
          .length,
        inProgressTasks: project.tasks.filter(t => t.status === 'IN_PROGRESS')
          .length,
        todoTasks: project.tasks.filter(t => t.status === 'TODO').length,
        overdueTasks: project.tasks.filter(
          t =>
            t.due_date &&
            new Date(t.due_date) < new Date() &&
            t.status !== 'COMPLETED',
        ).length,
        completionRate:
          project.tasks.length > 0
            ? Math.round(
                (project.tasks.filter(t => t.status === 'COMPLETED').length /
                  project.tasks.length) *
                  100,
              )
            : 0,
      };

      if (format === 'csv') {
        // Generate CSV report
        const csvContent = this.generateProjectCSVReport(project, stats);

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `project-${project.name.replace(/\s+/g, '-')}-${timestamp}.csv`;
        const filepath = path.join(this.exportDir, filename);

        await fs.writeFile(filepath, csvContent, 'utf-8');

        return { filepath, filename };
      } else {
        // Generate PDF report
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `project-${project.name.replace(/\s+/g, '-')}-${timestamp}.pdf`;
        const filepath = path.join(this.exportDir, filename);

        await this.generateProjectPDF(filepath, project, stats);

        return { filepath, filename };
      }
    } catch (error) {
      this.logger.error('Failed to export project report', error);
      throw error;
    }
  }

  /**
   * Generate CSV report for a project
   */
  private generateProjectCSVReport(
    project: ProjectWithRelations,
    stats: ProjectStats,
  ): string {
    const sections = [];

    // Project summary
    sections.push('PROJECT SUMMARY');
    sections.push(`Name,${this.escapeCSV(project.name)}`);
    sections.push(`Description,${this.escapeCSV(project.description || '')}`);
    sections.push(`Created,${project.created_at.toISOString()}`);
    sections.push(`Total Tasks,${stats.totalTasks}`);
    sections.push(`Completed,${stats.completedTasks}`);
    sections.push(`In Progress,${stats.inProgressTasks}`);
    sections.push(`Todo,${stats.todoTasks}`);
    sections.push(`Overdue,${stats.overdueTasks}`);
    sections.push(`Completion Rate,${stats.completionRate}%`);
    sections.push('');

    // Team members
    sections.push('TEAM MEMBERS');
    sections.push('Name,Email,Role,Joined');
    project.members.forEach(member => {
      sections.push(
        [
          `${member.user.first_name || ''} ${member.user.last_name || ''}`,
          member.user.email,
          member.role,
          member.joined_at.toISOString(),
        ].join(','),
      );
    });
    sections.push('');

    // Tasks
    sections.push('TASKS');
    sections.push('Title,Status,Priority,Assignee,Due Date,Tags');
    project.tasks.forEach(task => {
      sections.push(
        [
          this.escapeCSV(task.title),
          task.status,
          task.priority,
          task.assignee
            ? `${task.assignee.first_name || ''} ${task.assignee.last_name || ''}`
            : 'Unassigned',
          task.due_date ? task.due_date.toISOString() : '',
          task.tags.map(t => t.tag.name).join('; '),
        ].join(','),
      );
    });

    return sections.join('\n');
  }

  /**
   * Generate PDF report for a project
   */
  private async generateProjectPDF(
    filepath: string,
    project: ProjectWithRelations,
    stats: ProjectStats,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const stream = doc.pipe(fsSync.createWriteStream(filepath));

      // Header
      doc
        .fontSize(24)
        .font('Helvetica-Bold')
        .text('Project Report', { align: 'center' });
      doc
        .fontSize(18)
        .font('Helvetica')
        .fillColor('#2563eb')
        .text(project.name, { align: 'center' });
      doc.fillColor('#000000');
      doc.moveDown();

      // Project metadata
      doc.fontSize(10).font('Helvetica');
      doc.text(`Generated: ${new Date().toLocaleString()}`, { align: 'right' });
      doc.text(`Status: ${project.is_archived ? 'Archived' : 'Active'}`, {
        align: 'right',
      });
      doc.moveDown();

      // Description
      if (project.description) {
        doc.fontSize(12).font('Helvetica-Bold').text('Description');
        doc
          .fontSize(10)
          .font('Helvetica')
          .text(project.description, { width: 450 });
        doc.moveDown();
      }

      // Statistics section
      doc.fontSize(14).font('Helvetica-Bold').text('Project Statistics');
      doc.moveDown(0.5);

      // Create statistics grid
      const startY = doc.y;
      const colWidth = 150;
      const rowHeight = 60;

      // First row of stats
      this.drawStatBox(
        doc,
        50,
        startY,
        colWidth,
        rowHeight,
        'Total Tasks',
        stats.totalTasks.toString(),
      );
      this.drawStatBox(
        doc,
        210,
        startY,
        colWidth,
        rowHeight,
        'Completed',
        `${stats.completedTasks} (${stats.completionRate}%)`,
        '#10b981',
      );
      this.drawStatBox(
        doc,
        370,
        startY,
        colWidth,
        rowHeight,
        'In Progress',
        stats.inProgressTasks.toString(),
        '#3b82f6',
      );

      // Second row of stats
      this.drawStatBox(
        doc,
        50,
        startY + rowHeight + 10,
        colWidth,
        rowHeight,
        'Todo',
        stats.todoTasks.toString(),
        '#6b7280',
      );
      this.drawStatBox(
        doc,
        210,
        startY + rowHeight + 10,
        colWidth,
        rowHeight,
        'Overdue',
        stats.overdueTasks.toString(),
        stats.overdueTasks > 0 ? '#dc2626' : '#6b7280',
      );

      doc.y = startY + rowHeight * 2 + 30;

      // Team Members section
      doc.fontSize(14).font('Helvetica-Bold').text('Team Members');
      doc.moveDown(0.5);

      doc.fontSize(10).font('Helvetica');
      project.members.forEach(member => {
        const name =
          `${member.user.first_name || ''} ${member.user.last_name || ''}`.trim() ||
          member.user.email;
        const roleColor =
          member.role === 'ADMIN'
            ? '#dc2626'
            : member.role === 'MEMBER'
              ? '#3b82f6'
              : '#6b7280';
        doc
          .text(`• ${name}`, { continued: true })
          .fillColor(roleColor)
          .text(` [${member.role}]`);
        doc.fillColor('#000000');
        doc.text(`  ${member.user.email}`, { indent: 20 });
        doc.text(`  Joined: ${member.joined_at.toLocaleDateString()}`, {
          indent: 20,
        });
        doc.moveDown(0.5);
      });

      // Tasks breakdown
      if (doc.y > 500) {
        doc.addPage();
      } else {
        doc.moveDown();
      }

      doc.fontSize(14).font('Helvetica-Bold').text('Tasks Overview');
      doc.moveDown(0.5);

      const tasksByStatus = {
        TODO: project.tasks.filter(t => t.status === 'TODO'),
        IN_PROGRESS: project.tasks.filter(t => t.status === 'IN_PROGRESS'),
        IN_REVIEW: project.tasks.filter(t => t.status === 'IN_REVIEW'),
        COMPLETED: project.tasks.filter(t => t.status === 'COMPLETED'),
      };

      Object.entries(tasksByStatus).forEach(([status, tasks]) => {
        if (tasks.length > 0) {
          const statusColor = this.getStatusColor(status as TaskStatus);
          doc
            .fontSize(12)
            .font('Helvetica-Bold')
            .fillColor(statusColor)
            .text(`${status} (${tasks.length})`);
          doc.fillColor('#000000');
          doc.fontSize(10).font('Helvetica');

          tasks.slice(0, 5).forEach(task => {
            const assignee = task.assignee
              ? `${task.assignee.first_name || ''} ${task.assignee.last_name || ''}`.trim() ||
                task.assignee.email
              : 'Unassigned';
            doc.text(`  • ${task.title}`, { indent: 20 });
            doc
              .fontSize(9)
              .fillColor('#6b7280')
              .text(`    Priority: ${task.priority} | Assignee: ${assignee}`, {
                indent: 20,
              });
            if (task.due_date) {
              doc.text(
                `    Due: ${new Date(task.due_date).toLocaleDateString()}`,
                { indent: 20 },
              );
            }
            doc.fillColor('#000000').fontSize(10);
          });

          if (tasks.length > 5) {
            doc
              .fontSize(9)
              .fillColor('#6b7280')
              .text(`    ... and ${tasks.length - 5} more`, { indent: 20 });
            doc.fillColor('#000000').fontSize(10);
          }

          doc.moveDown(0.5);

          if (doc.y > 700) {
            doc.addPage();
          }
        }
      });

      // Footer
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#6b7280')
        .text('Generated by Task Management System', 50, 750, {
          align: 'center',
        });

      doc.end();

      stream.on('finish', resolve);
      stream.on('error', reject);
    });
  }

  /**
   * Draw a statistics box
   */
  private drawStatBox(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    value: string,
    color = '#000000',
  ): void {
    // Draw border
    doc.rect(x, y, width, height).lineWidth(1).strokeColor('#e5e7eb').stroke();

    // Draw label
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#6b7280')
      .text(label, x + 10, y + 10, { width: width - 20 });

    // Draw value
    doc
      .fontSize(18)
      .font('Helvetica-Bold')
      .fillColor(color)
      .text(value, x + 10, y + 30, { width: width - 20 });

    doc.fillColor('#000000');
  }

  /**
   * Escape CSV special characters
   */
  private escapeCSV(inputValue: string): string {
    if (!inputValue) return '';

    let value = inputValue;
    // If value contains comma, newline, or quotes, wrap in quotes
    if (value.includes(',') || value.includes('\n') || value.includes('"')) {
      // Escape quotes by doubling them
      value = value.replace(/"/g, '""');
      return `"${value}"`;
    }

    return value;
  }

  /**
   * Cleans up old export files to prevent storage accumulation
   *
   * Removes export files that are older than 24 hours from the exports directory.
   * This helps maintain disk space and prevents sensitive exported data from
   * lingering on the server longer than necessary for security reasons.
   *
   * The method operates safely with error handling to ensure cleanup failures
   * don't affect the application's core functionality.
   *
   * @returns Promise that resolves when cleanup is complete
   *
   * @throws Does not throw - errors are logged and handled gracefully
   *
   * @example
   * ```typescript
   * // Typically called by a scheduled job
   * await exportService.cleanupOldExports();
   * ```
   */
  async cleanupOldExports(): Promise<void> {
    try {
      const files = await fs.readdir(this.exportDir);
      const now = Date.now();
      const maxAge = 24 * 60 * 60 * 1000; // 24 hours

      for (const file of files) {
        const filepath = path.join(this.exportDir, file);
        const stats = await fs.stat(filepath);

        if (now - stats.mtime.getTime() > maxAge) {
          await fs.unlink(filepath);
          this.logger.debug(`Deleted old export file: ${file}`);
        }
      }
    } catch (error) {
      this.logger.error('Failed to cleanup old exports', error);
    }
  }
}
