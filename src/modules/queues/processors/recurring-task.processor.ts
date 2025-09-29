import { Process, Processor, InjectQueue } from '@nestjs/bull';
import { Logger, Injectable, Inject } from '@nestjs/common';
import type { Job, Queue } from 'bull';
import type { IRecurringTaskService } from '@common/interfaces';
import {
  IWebSocketTaskEmitter,
  WEBSOCKET_TASK_EMITTER,
  createUUID,
} from '@common/interfaces/websocket-events.interface';
import { QUEUE_NAMES, JOB_TYPES } from '../constants/queue.constants';

/**
 * Processor for handling recurring task generation
 *
 * This processor runs periodically to check for recurring task patterns
 * that are due for task generation and creates the appropriate tasks.
 */
@Processor(QUEUE_NAMES.RECURRING_TASKS)
@Injectable()
export class RecurringTaskProcessor {
  private readonly logger = new Logger(RecurringTaskProcessor.name);

  constructor(
    @Inject('IRecurringTaskService')
    private readonly recurringTasksService: IRecurringTaskService,
    @Inject(WEBSOCKET_TASK_EMITTER)
    private readonly webSocketEmitter: IWebSocketTaskEmitter,
    @InjectQueue(QUEUE_NAMES.NOTIFICATIONS)
    private readonly notificationQueue: Queue,
  ) {}

  /**
   * Log errors with appropriate level based on environment.
   * In test environment, uses debug level to reduce noise.
   */
  private logError(message: string, error?: unknown): void {
    // Check for test environment using multiple indicators
    const isTestEnv =
      process.env.NODE_ENV === 'test' ||
      process.env.JEST_WORKER_ID !== undefined ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
      (global as any).expect !== undefined ||
      process.argv.some(arg => arg.includes('jest'));

    if (isTestEnv) {
      this.logger.debug(message, error);
    } else {
      this.logger.error(message, error);
    }
  }

  /**
   * Process recurring task generation job
   *
   * This job runs every hour to check for patterns that need task generation
   */
  @Process(JOB_TYPES.GENERATE_RECURRING_TASKS)
  async handleGenerateTasks(job: Job): Promise<void> {
    this.logger.log('Starting recurring task generation job');

    try {
      const startTime = Date.now();

      // Generate tasks for all due patterns
      const generatedTasks =
        await this.recurringTasksService.generateDueTasks();

      const processingTime = Date.now() - startTime;

      this.logger.log(
        `Generated ${generatedTasks.length} tasks in ${processingTime}ms`,
      );

      // Notify via WebSocket for each generated task
      for (const task of generatedTasks) {
        // Emit task created event to project room (don't fail if WebSocket fails)
        try {
          this.webSocketEmitter.emitTaskCreated({
            projectId: task.project_id,
            userId: task.creator_id,
            task: {
              id: task.id,
              title: task.title,
              description: task.description || undefined,
              status: task.status,
              priority: task.priority,
              position: task.position,
              dueDate: task.due_date,
              assigneeId: task.assignee_id,
              creatorId: task.creator_id,
              createdAt: task.created_at,
            },
            assignee: task.assignee
              ? {
                  id: createUUID(task.assignee.id),
                  email: task.assignee.email,
                  firstName: task.assignee.first_name || undefined,
                  lastName: task.assignee.last_name || undefined,
                }
              : undefined,
            creator: {
              id: createUUID(task.creator.id),
              email: task.creator.email,
              firstName: task.creator.first_name || undefined,
              lastName: task.creator.last_name || undefined,
            },
          });
        } catch (error) {
          this.logger.warn(
            `Failed to emit WebSocket event for task ${task.id}`,
            error,
          );
        }

        // Queue notification for assignee if applicable (don't fail if queue fails)
        if (task.assignee_id) {
          try {
            await this.notificationQueue.add(
              JOB_TYPES.TASK_REMINDER,
              {
                taskId: task.id,
                userId: task.assignee_id,
                reminderType: 'recurring_assigned',
                taskTitle: task.title,
                projectId: task.project_id,
                projectName: task.project.name,
                metadata: {
                  recurring_pattern_id: task.recurring_pattern_id,
                  assigneeName: task.assignee
                    ? `${task.assignee.first_name || ''} ${task.assignee.last_name || ''}`.trim() ||
                      task.assignee.email
                    : undefined,
                },
              },
              {
                delay: 0, // Send immediately
              },
            );
          } catch (error) {
            this.logger.warn(
              `Failed to queue notification for task ${task.id}`,
              error,
            );
          }
        }

        this.logger.debug(`Processed generated task ${task.id}: ${task.title}`);
      }

      // Log job completion
      await job.log(
        `Successfully generated ${generatedTasks.length} tasks at ${new Date().toISOString()}`,
      );
    } catch (error) {
      this.logError('Failed to generate recurring tasks', error);
      throw error; // This will trigger retry logic
    }
  }

  /**
   * Handle failed job
   *
   * This is called when a job fails after all retries
   */
  onFailed(job: Job, error: Error): void {
    this.logger.error(
      `Recurring task generation job ${job.id} failed after ${job.attemptsMade} attempts`,
      {
        error: error.message,
        stack: error.stack,
        data: job.data as unknown,
      },
    );

    // Could send alert to admins here
  }

  /**
   * Handle completed job
   */
  onCompleted(job: Job): void {
    this.logger.debug(
      `Recurring task generation job ${job.id} completed successfully`,
    );
  }
}
