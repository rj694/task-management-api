import { PartialType } from '@nestjs/swagger';
import { CreateTaskTemplateDto } from './create-task-template.dto';

/**
 * DTO for updating an existing task template
 * All fields are optional for partial updates
 */
export class UpdateTaskTemplateDto extends PartialType(CreateTaskTemplateDto) {}
