/**
 * Interface for project access checking operations
 *
 * This interface allows guards to depend on abstractions
 * rather than concrete implementations, breaking circular dependencies.
 */
export interface IProjectAccessService {
  /**
   * Check if a user has access to a project
   * @param projectId - The project ID to check
   * @param userId - The user ID to check
   * @returns Promise<boolean> - True if user has access, false otherwise
   */
  hasAccess(projectId: string, userId: string): Promise<boolean>;

  /**
   * Check if a project exists
   * @param projectId - The project ID to check
   * @returns Promise<boolean> - True if project exists, false otherwise
   */
  exists(projectId: string): Promise<boolean>;
}
