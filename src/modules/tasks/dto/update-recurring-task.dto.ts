import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateRecurringTaskDto } from './create-recurring-task.dto';

/**
 * DTO for updating a recurring task pattern
 *
 * All fields are optional except those that shouldn't be changed after creation.
 * Omits startsAt as the start date shouldn't change after pattern creation.
 */
export class UpdateRecurringTaskDto extends PartialType(
  OmitType(CreateRecurringTaskDto, ['startsAt'] as const),
) {}
