/**
 * Projects module exports
 *
 * Export all project-related components for clean imports throughout the application
 */

// Module
export { ProjectsModule } from './projects.module';

// Services
export { ProjectsService } from './services';
export type { ProjectWithDetails } from './services';

// Controllers
export { ProjectsController } from './controllers';

// DTOs
export {
  CreateProjectDto,
  UpdateProjectDto,
  ProjectResponseDto,
  ProjectOwnerDto,
} from './dto';

// Guards
export {
  ProjectOwnershipGuard,
  ProjectMembershipGuard,
  ProjectRoleGuard,
  RequireProjectRoles,
} from './guards';
