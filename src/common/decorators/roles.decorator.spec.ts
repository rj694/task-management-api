import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import {
  Roles,
  AdminOnly,
  ProjectRoles,
  ProjectAdminOnly,
  ProjectMemberOrAdmin,
  UserRole,
  ProjectRole,
  ROLES_KEY,
  PROJECT_ROLES_KEY,
  getRequiredRoles,
  getRequiredProjectRoles,
} from './roles.decorator';
import { createMockDecoratorExecutionContext } from '../test-utils';

describe('Roles Decorators', () => {
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
  });

  describe('@Roles()', () => {
    it('should set roles metadata with correct key and value', () => {
      class TestController {
        @Roles(UserRole.ADMIN)
        adminOnlyMethod(): void {
          // Admin only method
        }

        @Roles(UserRole.ADMIN, UserRole.MODERATOR)
        adminOrModeratorMethod(): void {
          // Admin or moderator method
        }

        normalMethod(): void {
          // Normal method without roles
        }
      }

      const controller = new TestController();

      const adminRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.adminOnlyMethod,
      );
      const adminModRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.adminOrModeratorMethod,
      );
      const normalRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.normalMethod,
      );

      expect(adminRoles).toEqual([UserRole.ADMIN]);
      expect(adminModRoles).toEqual([UserRole.ADMIN, UserRole.MODERATOR]);
      expect(normalRoles).toBeUndefined();
    });

    it('should work when applied to a class', () => {
      @Roles(UserRole.ADMIN)
      class TestController {
        testMethod(): void {
          // Test method
        }
      }

      const roles = reflector.get<UserRole[]>(ROLES_KEY, TestController);
      expect(roles).toEqual([UserRole.ADMIN]);
    });

    it('should handle single and multiple roles', () => {
      class TestController {
        @Roles(UserRole.USER)
        singleRole(): void {}

        @Roles(UserRole.ADMIN, UserRole.MODERATOR, UserRole.USER)
        multipleRoles(): void {}

        @Roles()
        noRoles(): void {}
      }

      const controller = new TestController();

      const singleRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.singleRole,
      );
      const multipleRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.multipleRoles,
      );
      const noRoles = reflector.get<UserRole[]>(ROLES_KEY, controller.noRoles);

      expect(singleRoles).toEqual([UserRole.USER]);
      expect(multipleRoles).toEqual([
        UserRole.ADMIN,
        UserRole.MODERATOR,
        UserRole.USER,
      ]);
      expect(noRoles).toEqual([]);
    });
  });

  describe('@AdminOnly()', () => {
    it('should set metadata equivalent to @Roles(UserRole.ADMIN)', () => {
      class TestController {
        @AdminOnly()
        adminOnlyMethod(): void {}

        @Roles(UserRole.ADMIN)
        explicitAdminMethod(): void {}
      }

      const controller = new TestController();

      const adminOnlyRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.adminOnlyMethod,
      );
      const explicitAdminRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.explicitAdminMethod,
      );

      expect(adminOnlyRoles).toEqual([UserRole.ADMIN]);
      expect(explicitAdminRoles).toEqual([UserRole.ADMIN]);
      expect(adminOnlyRoles).toEqual(explicitAdminRoles);
    });
  });

  describe('@ProjectRoles()', () => {
    it('should set project roles metadata with correct key and value', () => {
      class TestController {
        @ProjectRoles(ProjectRole.ADMIN)
        projectAdminMethod(): void {}

        @ProjectRoles(ProjectRole.MEMBER, ProjectRole.ADMIN)
        projectMemberOrAdminMethod(): void {}

        normalMethod(): void {}
      }

      const controller = new TestController();

      const adminRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.projectAdminMethod,
      );
      const memberAdminRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.projectMemberOrAdminMethod,
      );
      const normalRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.normalMethod,
      );

      expect(adminRoles).toEqual([ProjectRole.ADMIN]);
      expect(memberAdminRoles).toEqual([ProjectRole.MEMBER, ProjectRole.ADMIN]);
      expect(normalRoles).toBeUndefined();
    });

    it('should handle all project roles', () => {
      class TestController {
        @ProjectRoles(ProjectRole.VIEWER)
        viewerMethod(): void {}

        @ProjectRoles(ProjectRole.MEMBER)
        memberMethod(): void {}

        @ProjectRoles(ProjectRole.ADMIN)
        adminMethod(): void {}

        @ProjectRoles(ProjectRole.VIEWER, ProjectRole.MEMBER, ProjectRole.ADMIN)
        allRolesMethod(): void {}
      }

      const controller = new TestController();

      const viewerRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.viewerMethod,
      );
      const memberRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.memberMethod,
      );
      const adminRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.adminMethod,
      );
      const allRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.allRolesMethod,
      );

      expect(viewerRoles).toEqual([ProjectRole.VIEWER]);
      expect(memberRoles).toEqual([ProjectRole.MEMBER]);
      expect(adminRoles).toEqual([ProjectRole.ADMIN]);
      expect(allRoles).toEqual([
        ProjectRole.VIEWER,
        ProjectRole.MEMBER,
        ProjectRole.ADMIN,
      ]);
    });
  });

  describe('@ProjectAdminOnly()', () => {
    it('should set metadata equivalent to @ProjectRoles(ProjectRole.ADMIN)', () => {
      class TestController {
        @ProjectAdminOnly()
        projectAdminOnlyMethod(): void {}

        @ProjectRoles(ProjectRole.ADMIN)
        explicitProjectAdminMethod(): void {}
      }

      const controller = new TestController();

      const adminOnlyRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.projectAdminOnlyMethod,
      );
      const explicitAdminRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.explicitProjectAdminMethod,
      );

      expect(adminOnlyRoles).toEqual([ProjectRole.ADMIN]);
      expect(explicitAdminRoles).toEqual([ProjectRole.ADMIN]);
      expect(adminOnlyRoles).toEqual(explicitAdminRoles);
    });
  });

  describe('@ProjectMemberOrAdmin()', () => {
    it('should set metadata equivalent to @ProjectRoles(ProjectRole.MEMBER, ProjectRole.ADMIN)', () => {
      class TestController {
        @ProjectMemberOrAdmin()
        memberOrAdminMethod(): void {}

        @ProjectRoles(ProjectRole.MEMBER, ProjectRole.ADMIN)
        explicitMemberAdminMethod(): void {}
      }

      const controller = new TestController();

      const memberAdminRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.memberOrAdminMethod,
      );
      const explicitRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.explicitMemberAdminMethod,
      );

      expect(memberAdminRoles).toEqual([ProjectRole.MEMBER, ProjectRole.ADMIN]);
      expect(explicitRoles).toEqual([ProjectRole.MEMBER, ProjectRole.ADMIN]);
      expect(memberAdminRoles).toEqual(explicitRoles);
    });
  });

  describe('getRequiredRoles', () => {
    let mockExecutionContext: ExecutionContext;
    let mockHandler: jest.Mock;
    let mockClass: jest.Mock;

    beforeEach(() => {
      mockHandler = jest.fn();
      mockClass = jest.fn();

      mockExecutionContext = {
        getHandler: () => mockHandler,
        getClass: () => mockClass,
      } as unknown as ExecutionContext;
    });

    it('should return roles from metadata', () => {
      const expectedRoles = [UserRole.ADMIN, UserRole.MODERATOR];
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(expectedRoles);

      const result = getRequiredRoles(reflector, mockExecutionContext);

      expect(result).toBe(expectedRoles);
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
        mockHandler,
        mockClass,
      ]);
    });

    it('should return undefined when no roles are set', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

      const result = getRequiredRoles(reflector, mockExecutionContext);

      expect(result).toBeUndefined();
    });

    it('should handle empty roles array', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([]);

      const result = getRequiredRoles(reflector, mockExecutionContext);

      expect(result).toEqual([]);
    });
  });

  describe('getRequiredProjectRoles', () => {
    let mockExecutionContext: ExecutionContext;
    let mockHandler: jest.Mock;
    let mockClass: jest.Mock;

    beforeEach(() => {
      mockHandler = jest.fn();
      mockClass = jest.fn();

      mockExecutionContext = {
        getHandler: () => mockHandler,
        getClass: () => mockClass,
      } as unknown as ExecutionContext;
    });

    it('should return project roles from metadata', () => {
      const expectedRoles = [ProjectRole.MEMBER, ProjectRole.ADMIN];
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(expectedRoles);

      const result = getRequiredProjectRoles(reflector, mockExecutionContext);

      expect(result).toBe(expectedRoles);
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
        PROJECT_ROLES_KEY,
        [mockHandler, mockClass],
      );
    });

    it('should return undefined when no project roles are set', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

      const result = getRequiredProjectRoles(reflector, mockExecutionContext);

      expect(result).toBeUndefined();
    });

    it('should handle empty project roles array', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([]);

      const result = getRequiredProjectRoles(reflector, mockExecutionContext);

      expect(result).toEqual([]);
    });
  });

  describe('integration tests', () => {
    it('should work end-to-end with getRequiredRoles', () => {
      class TestController {
        @Roles(UserRole.ADMIN)
        adminEndpoint(): string {
          return 'admin';
        }

        @Roles(UserRole.USER, UserRole.MODERATOR)
        userOrModEndpoint(): string {
          return 'user or mod';
        }

        publicEndpoint(): string {
          return 'public';
        }
      }

      const controller = new TestController();

      // Test admin endpoint
      const adminContext = createMockDecoratorExecutionContext(
        controller.adminEndpoint,
        TestController,
      );

      const adminRoles = getRequiredRoles(reflector, adminContext);
      expect(adminRoles).toEqual([UserRole.ADMIN]);

      // Test user or moderator endpoint
      const userModContext = createMockDecoratorExecutionContext(
        controller.userOrModEndpoint,
        TestController,
      );

      const userModRoles = getRequiredRoles(reflector, userModContext);
      expect(userModRoles).toEqual([UserRole.USER, UserRole.MODERATOR]);

      // Test public endpoint (no roles)
      const publicContext = createMockDecoratorExecutionContext(
        controller.publicEndpoint,
        TestController,
      );

      const publicRoles = getRequiredRoles(reflector, publicContext);
      expect(publicRoles).toBeUndefined();
    });

    it('should work end-to-end with getRequiredProjectRoles', () => {
      class TestController {
        @ProjectRoles(ProjectRole.ADMIN)
        adminEndpoint(): string {
          return 'admin';
        }

        @ProjectMemberOrAdmin()
        memberOrAdminEndpoint(): string {
          return 'member or admin';
        }

        publicEndpoint(): string {
          return 'public';
        }
      }

      const controller = new TestController();

      // Test project admin endpoint
      const adminContext = createMockDecoratorExecutionContext(
        controller.adminEndpoint,
        TestController,
      );

      const adminRoles = getRequiredProjectRoles(reflector, adminContext);
      expect(adminRoles).toEqual([ProjectRole.ADMIN]);

      // Test member or admin endpoint
      const memberAdminContext = createMockDecoratorExecutionContext(
        controller.memberOrAdminEndpoint,
        TestController,
      );

      const memberAdminRoles = getRequiredProjectRoles(
        reflector,
        memberAdminContext,
      );
      expect(memberAdminRoles).toEqual([ProjectRole.MEMBER, ProjectRole.ADMIN]);

      // Test public endpoint (no project roles)
      const publicContext = createMockDecoratorExecutionContext(
        controller.publicEndpoint,
        TestController,
      );

      const publicRoles = getRequiredProjectRoles(reflector, publicContext);
      expect(publicRoles).toBeUndefined();
    });

    it('should handle inheritance correctly', () => {
      class BaseController {
        @Roles(UserRole.USER)
        baseMethod(): void {}
      }

      class DerivedController extends BaseController {
        @AdminOnly()
        derivedMethod(): void {}
      }

      const controller = new DerivedController();

      const baseRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.baseMethod,
      );
      const derivedRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.derivedMethod,
      );

      expect(baseRoles).toEqual([UserRole.USER]);
      expect(derivedRoles).toEqual([UserRole.ADMIN]);
    });

    it('should differentiate between user roles and project roles', () => {
      class TestController {
        @Roles(UserRole.ADMIN)
        userAdminMethod(): void {}

        @ProjectRoles(ProjectRole.ADMIN)
        projectAdminMethod(): void {}
      }

      const controller = new TestController();

      // User roles should not appear in project roles metadata
      const userMethodProjectRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.userAdminMethod,
      );
      const userMethodUserRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.userAdminMethod,
      );

      // Project roles should not appear in user roles metadata
      const projectMethodUserRoles = reflector.get<UserRole[]>(
        ROLES_KEY,
        controller.projectAdminMethod,
      );
      const projectMethodProjectRoles = reflector.get<ProjectRole[]>(
        PROJECT_ROLES_KEY,
        controller.projectAdminMethod,
      );

      expect(userMethodProjectRoles).toBeUndefined();
      expect(userMethodUserRoles).toEqual([UserRole.ADMIN]);
      expect(projectMethodUserRoles).toBeUndefined();
      expect(projectMethodProjectRoles).toEqual([ProjectRole.ADMIN]);
    });
  });
});
