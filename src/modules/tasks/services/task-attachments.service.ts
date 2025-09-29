import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
  Inject,
} from '@nestjs/common';
import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import { FileValidationService, FileUploadService } from '@common/services';
import {
  IWebSocketTaskEmitter,
  WEBSOCKET_TASK_EMITTER,
  createUUID,
  type EventUser,
} from '@common/interfaces/websocket-events.interface';
import type { FileUploadMetadata } from '@common/services/file-validation.service';
import type { TaskAttachment, Task, ActivityType } from '@prisma/client';

/**
 * Task attachment with includes
 */
type TaskAttachmentWithIncludes = TaskAttachment & {
  task: {
    id: string;
    title: string;
    project_id: string;
  };
  user: {
    id: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
  };
};

/**
 * Task attachment creation data
 */
export interface CreateAttachmentData {
  taskId: string;
  userId: string;
  file: FileUploadMetadata;
}

/**
 * Task attachment filter options
 */
export interface AttachmentFilterOptions {
  taskId?: string;
  userId?: string;
  mimeType?: string;
  limit?: number;
  offset?: number;
}

/**
 * Service for managing task attachments
 */
@Injectable()
export class TaskAttachmentsService {
  private readonly logger = new Logger(TaskAttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLoggingService: ActivityLoggingService,
    private readonly fileValidationService: FileValidationService,
    private readonly fileUploadService: FileUploadService,
    @Inject(WEBSOCKET_TASK_EMITTER)
    private readonly webSocketEmitter: IWebSocketTaskEmitter,
  ) {}

  /**
   * Upload and create a new task attachment
   */
  async createAttachment(
    data: CreateAttachmentData,
  ): Promise<TaskAttachmentWithIncludes> {
    const { taskId, userId, file } = data;

    // Verify task exists and user has access
    const task = await this.getTaskWithPermissionCheck(taskId, userId);

    // Check if user has reached the maximum number of attachments for this task
    await this.checkAttachmentLimits(taskId);

    // Validate the uploaded file
    const validationResult =
      await this.fileValidationService.validateFile(file);
    if (!validationResult.isValid) {
      throw new BadRequestException(
        `File validation failed: ${validationResult.errors.join(', ')}`,
      );
    }

    // Store the file
    const storageResult = await this.fileUploadService.storeFile(
      file,
      validationResult,
    );
    if (!storageResult.success) {
      throw new BadRequestException(
        `File storage failed: ${storageResult.error}`,
      );
    }

    try {
      // Create database record
      const attachment = await this.prisma.taskAttachment.create({
        data: {
          task_id: taskId,
          user_id: userId,
          original_filename: validationResult.originalName,
          stored_filename: storageResult.storedFilename,
          mime_type: validationResult.mimeType,
          file_size: storageResult.fileSize,
          upload_path: storageResult.uploadPath,
        },
        include: {
          task: {
            select: {
              id: true,
              title: true,
              project_id: true,
            },
          },
          user: {
            select: {
              id: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
        },
      });

      // Log activity
      await this.activityLoggingService.logActivity({
        userId,
        projectId: task.project_id,
        taskId,
        type: 'TASK_ATTACHMENT_ADDED' as ActivityType,
        description: `Added attachment "${validationResult.originalName}" to task "${task.title}"`,
        metadata: {
          attachmentId: attachment.id,
          fileName: validationResult.originalName,
          fileSize: storageResult.fileSize,
          mimeType: validationResult.mimeType,
        },
      });

      // Emit WebSocket event
      this.webSocketEmitter.emitTaskAttachmentAdded({
        projectId: task.project_id,
        userId,
        taskId,
        taskTitle: task.title,
        attachment: {
          id: attachment.id,
          originalFilename: validationResult.originalName,
          mimeType: validationResult.mimeType,
          fileSize: storageResult.fileSize,
          isImage: validationResult.mimeType.startsWith('image/'),
          isDocument:
            validationResult.mimeType.startsWith('application/') ||
            validationResult.mimeType === 'text/plain',
        },
        uploadedBy: {
          id: createUUID(userId),
          email: 'Unknown', // We don't have user email in this context
          firstName: attachment.user.first_name || undefined,
          lastName: attachment.user.last_name || undefined,
        } as EventUser,
      });

      this.logger.log(
        `Attachment created: ${attachment.id} for task ${taskId} by user ${userId}`,
      );

      return attachment;
    } catch (error) {
      // Clean up stored file if database operation failed
      await this.fileUploadService.deleteFile(storageResult.uploadPath);

      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to create attachment record for task ${taskId}: ${errorMessage}`,
        errorStack,
      );

      throw new BadRequestException('Failed to create attachment');
    }
  }

  /**
   * Get all attachments for a task
   */
  async getTaskAttachments(
    taskId: string,
    userId: string,
    options: AttachmentFilterOptions = {},
  ): Promise<{
    attachments: TaskAttachmentWithIncludes[];
    total: number;
  }> {
    // Verify task exists and user has access
    await this.getTaskWithPermissionCheck(taskId, userId);

    const { limit = 50, offset = 0, mimeType } = options;

    // Build where clause
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: any = {
      task_id: taskId,
    };

    if (mimeType) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      where.mime_type = mimeType;
    }

    // Get attachments with pagination
    const [attachments, total] = await Promise.all([
      this.prisma.taskAttachment.findMany({
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        where,
        include: {
          task: {
            select: {
              id: true,
              title: true,
              project_id: true,
            },
          },
          user: {
            select: {
              id: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
        },
        orderBy: {
          created_at: 'desc',
        },
        take: limit,
        skip: offset,
      }),
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      this.prisma.taskAttachment.count({ where }),
    ]);

    return { attachments, total };
  }

  /**
   * Get a specific attachment
   */
  async getAttachment(
    attachmentId: string,
    userId: string,
  ): Promise<TaskAttachmentWithIncludes> {
    const attachment = await this.prisma.taskAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        task: {
          select: {
            id: true,
            title: true,
            project_id: true,
          },
        },
        user: {
          select: {
            id: true,
            username: true,
            first_name: true,
            last_name: true,
          },
        },
      },
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    // Verify user has access to the task
    await this.getTaskWithPermissionCheck(attachment.task_id, userId);

    return attachment;
  }

  /**
   * Download attachment file
   */
  async downloadAttachment(
    attachmentId: string,
    userId: string,
  ): Promise<{
    buffer: Buffer;
    mimeType: string;
    originalName: string;
    fileSize: number;
  }> {
    const attachment = await this.getAttachment(attachmentId, userId);

    // Retrieve file from storage
    const fileResult = await this.fileUploadService.retrieveFile(
      attachment.upload_path,
      attachment.original_filename,
      attachment.mime_type,
    );

    if (!fileResult.success || !fileResult.buffer) {
      this.logger.error(
        `Failed to retrieve file for attachment ${attachmentId}: ${fileResult.error}`,
      );
      throw new NotFoundException('Attachment file not found or corrupted');
    }

    return {
      buffer: fileResult.buffer,
      mimeType: fileResult.mimeType,
      originalName: fileResult.originalName,
      fileSize: fileResult.fileSize,
    };
  }

  /**
   * Delete an attachment
   */
  async deleteAttachment(attachmentId: string, userId: string): Promise<void> {
    const attachment = await this.getAttachment(attachmentId, userId);

    // Check if user can delete this attachment
    // Users can delete their own attachments or if they have admin access to the project
    const canDelete = await this.canUserDeleteAttachment(attachment, userId);
    if (!canDelete) {
      throw new ForbiddenException(
        'You can only delete your own attachments unless you have admin access',
      );
    }

    // Delete from database first
    await this.prisma.taskAttachment.delete({
      where: { id: attachmentId },
    });

    // Delete file from storage
    const fileDeleted = await this.fileUploadService.deleteFile(
      attachment.upload_path,
    );
    if (!fileDeleted) {
      this.logger.warn(
        `Failed to delete file for attachment ${attachmentId} at ${attachment.upload_path}`,
      );
      // Don't fail the operation as the database record is already deleted
    }

    // Log activity
    await this.activityLoggingService.logActivity({
      userId,
      projectId: attachment.task.project_id,
      taskId: attachment.task_id,
      type: 'TASK_ATTACHMENT_DELETED' as ActivityType,
      description: `Deleted attachment "${attachment.original_filename}" from task "${attachment.task.title}"`,
      metadata: {
        attachmentId,
        fileName: attachment.original_filename,
        fileSize: attachment.file_size,
        mimeType: attachment.mime_type,
      },
    });

    // Emit WebSocket event
    this.webSocketEmitter.emitTaskAttachmentDeleted({
      projectId: attachment.task.project_id,
      userId,
      taskId: attachment.task_id,
      taskTitle: attachment.task.title,
      attachmentId,
      filename: attachment.original_filename,
      deletedBy: {
        id: createUUID(userId),
        email: 'Unknown', // We don't have user email in this context
        firstName: undefined,
        lastName: undefined,
      } as EventUser,
    });

    this.logger.log(
      `Attachment deleted: ${attachmentId} from task ${attachment.task_id} by user ${userId}`,
    );
  }

  /**
   * Get attachment statistics for a task
   */
  async getAttachmentStats(
    taskId: string,
    userId: string,
  ): Promise<{
    totalCount: number;
    totalSize: number;
    typeBreakdown: Array<{ mimeType: string; count: number; size: number }>;
  }> {
    // Verify task exists and user has access
    await this.getTaskWithPermissionCheck(taskId, userId);

    // Get attachment statistics
    const attachments = await this.prisma.taskAttachment.findMany({
      where: { task_id: taskId },
      select: {
        mime_type: true,
        file_size: true,
      },
    });

    const totalCount = attachments.length;
    const totalSize = attachments.reduce((sum, att) => sum + att.file_size, 0);

    // Group by MIME type
    const typeMap = new Map<string, { count: number; size: number }>();
    for (const attachment of attachments) {
      const existing = typeMap.get(attachment.mime_type) || {
        count: 0,
        size: 0,
      };
      typeMap.set(attachment.mime_type, {
        count: existing.count + 1,
        size: existing.size + attachment.file_size,
      });
    }

    const typeBreakdown = Array.from(typeMap.entries()).map(
      ([mimeType, stats]) => ({
        mimeType,
        ...stats,
      }),
    );

    return {
      totalCount,
      totalSize,
      typeBreakdown,
    };
  }

  /**
   * Check if task exists and user has access to it
   */
  private async getTaskWithPermissionCheck(
    taskId: string,
    userId: string,
  ): Promise<{ id: string; title: string; project_id: string }> {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        title: true,
        project_id: true,
        project: {
          select: {
            id: true,
            owner_id: true,
            members: {
              where: { user_id: userId },
              select: { role: true },
            },
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    // Check if user has access to the project
    const isOwner = task.project.owner_id === userId;
    const isMember = task.project.members.length > 0;

    if (!isOwner && !isMember) {
      throw new ForbiddenException('You do not have access to this task');
    }

    return {
      id: task.id,
      title: task.title,
      project_id: task.project_id,
    };
  }

  /**
   * Check attachment limits for a task
   */
  private async checkAttachmentLimits(taskId: string): Promise<void> {
    const attachmentCount = await this.prisma.taskAttachment.count({
      where: { task_id: taskId },
    });

    const { maxFilesPerTask } = this.fileUploadService.getUploadInfo();

    if (attachmentCount >= maxFilesPerTask) {
      throw new BadRequestException(
        `Maximum number of attachments (${maxFilesPerTask}) reached for this task`,
      );
    }
  }

  /**
   * Check if user can delete an attachment
   */
  private async canUserDeleteAttachment(
    attachment: TaskAttachmentWithIncludes,
    userId: string,
  ): Promise<boolean> {
    // User can delete their own attachment
    if (attachment.user_id === userId) {
      return true;
    }

    // Check if user has admin access to the project
    const projectMember = await this.prisma.projectMember.findUnique({
      where: {
        user_id_project_id: {
          user_id: userId,
          project_id: attachment.task.project_id,
        },
      },
    });

    if (projectMember && projectMember.role === 'ADMIN') {
      return true;
    }

    // Check if user is project owner
    const project = await this.prisma.project.findUnique({
      where: { id: attachment.task.project_id },
      select: { owner_id: true },
    });

    return project?.owner_id === userId;
  }
}
