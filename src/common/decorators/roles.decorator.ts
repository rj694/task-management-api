import { SetMetadata, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/**
 * Available user roles in the system
 * These should match the roles defined in your database/business logic
 */
export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
  MODERATOR = 'MODERATOR',
}

/**
 * Available project roles for project-based access control
 * These correspond to the ProjectRole enum in your Prisma schema
 */
export enum ProjectRole {
  VIEWER = 'VIEWER',
  MEMBER = 'MEMBER',
  ADMIN = 'ADMIN',
}

/**
 * Metadata key for storing required roles
 */
export const ROLES_KEY = 'roles';

/**
 * Metadata key for storing required project roles
 */
export const PROJECT_ROLES_KEY = 'projectRoles';

/**
 * Roles Decorator
 *
 * Specifies which user roles are required to access a route.
 * This decorator works with a roles guard to enforce role-based access control.
 *
 * @param roles - Array of roles that are allowed to access this route
 *
 * @example Basic role restriction
 * ```typescript
 * @Get('admin/users')
 * @Roles(UserRole.ADMIN)
 * @UseGuards(JwtAuthGuard, RolesGuard)
 * async getAllUsers() {
 *   return this.usersService.findAll();
 * }
 * ```
 *
 * @example Multiple roles allowed
 * ```typescript
 * @Delete('posts/:id')
 * @Roles(UserRole.ADMIN, UserRole.MODERATOR)
 * @UseGuards(JwtAuthGuard, RolesGuard)
 * async deletePost(@Param('id') id: string) {
 *   return this.postsService.delete(id);
 * }
 * ```
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Admin Only Decorator
 *
 * Convenience decorator for routes that require admin access only.
 *
 * @example
 * ```typescript
 * @Get('system/settings')
 * @AdminOnly()
 * @UseGuards(JwtAuthGuard, RolesGuard)
 * async getSystemSettings() {
 *   return this.systemService.getSettings();
 * }
 * ```
 */
export const AdminOnly = () => SetMetadata(ROLES_KEY, [UserRole.ADMIN]);

/**
 * Project Roles Decorator
 *
 * Specifies which project roles are required to access a project-related route.
 * This decorator works with a project roles guard to enforce project-based access control.
 *
 * @param roles - Array of project roles that are allowed to access this route
 *
 * @example Project admin only
 * ```typescript
 * @Delete('projects/:id')
 * @ProjectRoles(ProjectRole.ADMIN)
 * @UseGuards(JwtAuthGuard, ProjectRolesGuard)
 * async deleteProject(@Param('id') id: string) {
 *   return this.projectsService.delete(id);
 * }
 * ```
 *
 * @example Multiple project roles
 * ```typescript
 * @Post('projects/:id/tasks')
 * @ProjectRoles(ProjectRole.ADMIN, ProjectRole.MEMBER)
 * @UseGuards(JwtAuthGuard, ProjectRolesGuard)
 * async createTask(@Param('id') projectId: string, @Body() createTaskDto: CreateTaskDto) {
 *   return this.tasksService.create(projectId, createTaskDto);
 * }
 * ```
 */
export const ProjectRoles = (...roles: ProjectRole[]) =>
  SetMetadata(PROJECT_ROLES_KEY, roles);

/**
 * Project Admin Only Decorator
 *
 * Convenience decorator for routes that require project admin access only.
 *
 * @example
 * ```typescript
 * @Put('projects/:id/settings')
 * @ProjectAdminOnly()
 * @UseGuards(JwtAuthGuard, ProjectRolesGuard)
 * async updateProjectSettings(@Param('id') id: string, @Body() settings: any) {
 *   return this.projectsService.updateSettings(id, settings);
 * }
 * ```
 */
export const ProjectAdminOnly = () =>
  SetMetadata(PROJECT_ROLES_KEY, [ProjectRole.ADMIN]);

/**
 * Project Member Or Admin Decorator
 *
 * Convenience decorator for routes that require project member or admin access.
 *
 * @example
 * ```typescript
 * @Get('projects/:id/tasks')
 * @ProjectMemberOrAdmin()
 * @UseGuards(JwtAuthGuard, ProjectRolesGuard)
 * async getProjectTasks(@Param('id') id: string) {
 *   return this.tasksService.findByProject(id);
 * }
 * ```
 */
export const ProjectMemberOrAdmin = () =>
  SetMetadata(PROJECT_ROLES_KEY, [ProjectRole.MEMBER, ProjectRole.ADMIN]);

/**
 * Utility function to get required roles from route metadata
 *
 * @example Usage in RolesGuard
 * ```typescript
 * import { getRequiredRoles } from './decorators/roles.decorator';
 *
 * @Injectable()
 * export class RolesGuard implements CanActivate {
 *   constructor(private reflector: Reflector) {}
 *
 *   canActivate(context: ExecutionContext): boolean {
 *     const requiredRoles = getRequiredRoles(this.reflector, context);
 *     if (!requiredRoles) {
 *       return true;
 *     }
 *     const user = context.switchToHttp().getRequest().user;
 *     return requiredRoles.includes(user.role);
 *   }
 * }
 * ```
 */
export const getRequiredRoles = (
  reflector: Reflector,
  context: ExecutionContext,
): UserRole[] | undefined => {
  return reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
    context.getHandler(),
    context.getClass(),
  ]);
};

/**
 * Utility function to get required project roles from route metadata
 */
export const getRequiredProjectRoles = (
  reflector: Reflector,
  context: ExecutionContext,
): ProjectRole[] | undefined => {
  return reflector.getAllAndOverride<ProjectRole[]>(PROJECT_ROLES_KEY, [
    context.getHandler(),
    context.getClass(),
  ]);
};
