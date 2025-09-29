/**
 * Project Operations Load Testing Scenarios
 * Tests project CRUD operations, member management, and role-based access
 */

import { check, sleep } from 'k6';
import { Options } from 'k6/options';
import http, { Response } from 'k6/http';
import { Rate } from 'k6/metrics';
import {
  createTestConfig,
  getApiUrl,
  validateEnvironment,
} from '@utils/config';
import {
  generateTestProject,
  PREDEFINED_TEST_USERS,
  generateTestCredentials,
} from '@utils/test-data';
import {
  loginUser,
  createProject,
  getUserProjects,
  validateApiResponse,
  extractApiData,
  createAuthHeaders,
  simulateUserBehaviour,
  errorRate,
} from '@utils/helpers';
import type {
  ApiResponse,
  TestCredentials,
  TestProject,
  ScenarioOptions,
} from '@types/k6';

// Custom metrics for project scenarios
const projectCreationRate = new Rate('project_creation_success');
const projectListingRate = new Rate('project_listing_success');
const projectUpdateRate = new Rate('project_update_success');
const memberManagementRate = new Rate('member_management_success');
const projectDeletionRate = new Rate('project_deletion_success');

// Test configuration
const config = createTestConfig('load');

/**
 * k6 test configuration for project scenarios
 */
export const options: ScenarioOptions = {
  stages: config.stages,
  thresholds: {
    ...config.thresholds,
    // Project-specific thresholds
    'http_req_duration{name:projects}': ['p(95)<300', 'p(99)<800'],
    'http_reqs{name:projects}': ['rate>30'], // Project endpoints should handle 30+ RPS
    project_creation_success: ['rate>0.90'], // 90% project creation success
    project_listing_success: ['rate>0.95'], // 95% project listing success
    project_update_success: ['rate>0.92'], // 92% project update success
    member_management_success: ['rate>0.88'], // 88% member management success
  },
  scenarios: {
    // Project creation scenario
    project_creation: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 5 },
        { duration: '2m', target: 10 },
        { duration: '30s', target: 0 },
      ],
      gracefulStop: '30s',
      exec: 'testProjectCreation',
    },

    // Project listing and filtering
    project_listing: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 8 },
        { duration: '2m', target: 15 },
        { duration: '30s', target: 0 },
      ],
      startTime: '1m', // Start after some projects are created
      gracefulStop: '30s',
      exec: 'testProjectListing',
    },

    // Project updates and management
    project_management: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 3 },
        { duration: '1m30s', target: 8 },
        { duration: '30s', target: 0 },
      ],
      startTime: '1m30s', // Start after projects exist
      gracefulStop: '30s',
      exec: 'testProjectManagement',
    },

    // Member management operations
    member_management: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '45s', target: 4 },
        { duration: '1m', target: 6 },
        { duration: '30s', target: 0 },
      ],
      startTime: '2m', // Start after projects and users exist
      gracefulStop: '30s',
      exec: 'testMemberManagement',
    },
  },
};

/**
 * Interface for test data shared between scenarios
 */
interface ProjectTestData {
  authenticatedUsers: Array<{ credentials: TestCredentials; token: string }>;
  createdProjects: Array<{ project: TestProject; ownerId: string }>;
}

/**
 * Setup function - runs once before all scenarios
 */
export function setup(): ProjectTestData {
  console.log('Setting up project load tests...');

  // Validate environment configuration
  validateEnvironment();

  // Authenticate test users
  const authenticatedUsers: Array<{
    credentials: TestCredentials;
    token: string;
  }> = [];

  // Use predefined users or generate new ones
  const testUsers =
    PREDEFINED_TEST_USERS.length > 0
      ? PREDEFINED_TEST_USERS.slice(0, 10) // Use first 10 predefined users
      : Array.from({ length: 10 }, () => generateTestCredentials());

  for (const credentials of testUsers) {
    const token = loginUser(credentials);
    if (token) {
      authenticatedUsers.push({ credentials, token });
    }
  }

  console.log(
    `Authenticated ${authenticatedUsers.length} users for project testing`
  );

  return {
    authenticatedUsers,
    createdProjects: [],
  };
}

/**
 * Test project creation operations
 */
export function testProjectCreation(data: ProjectTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length === 0) {
      console.error(
        `[VU ${__VU}] No authenticated users available for project creation`
      );
      return;
    }

    // Select a random authenticated user
    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const { credentials, token } = data.authenticatedUsers[userIndex];

    console.log(`[VU ${__VU}] Creating project for user: ${credentials.email}`);

    // Generate project data
    const projectData = generateTestProject();

    // Create the project
    const response = createProject(token, projectData);

    const success = check(response, {
      'project creation successful': (r: Response) => r.status === 201,
      'response has project data': (r: Response) => {
        const apiResponse = validateApiResponse<{ project: TestProject }>(
          r,
          201
        );
        const project = extractApiData(apiResponse)?.project;
        return !!(project?.id && project?.name);
      },
    });

    projectCreationRate.add(success);

    if (success) {
      const apiResponse = validateApiResponse<{ project: TestProject }>(
        response,
        201
      );
      const project = extractApiData(apiResponse)?.project;

      if (project) {
        // Store created project for other scenarios (note: this is per-VU data)
        data.createdProjects.push({
          project,
          ownerId: credentials.userId || 'test-user',
        });
        console.log(
          `[VU ${__VU}] Project created successfully: ${project.name}`
        );
      }
    } else {
      console.warn(
        `[VU ${__VU}] Project creation failed for user: ${credentials.email}`
      );
    }

    // Simulate user think time
    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test project listing and filtering operations
 */
export function testProjectListing(data: ProjectTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length === 0) {
      console.error(
        `[VU ${__VU}] No authenticated users available for project listing`
      );
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const { credentials, token } = data.authenticatedUsers[userIndex];

    console.log(`[VU ${__VU}] Listing projects for user: ${credentials.email}`);

    // Test basic project listing
    const listResponse = getUserProjects(token, 25);

    const listSuccess = check(listResponse, {
      'project listing successful': (r: Response) => r.status === 200,
      'response has projects array': (r: Response) => {
        const apiResponse = validateApiResponse<{ projects: unknown[] }>(r);
        const data = extractApiData(apiResponse);
        return Array.isArray(data?.projects);
      },
    });

    projectListingRate.add(listSuccess);

    if (listSuccess) {
      // Test project listing with filters and pagination
      const filterTests = [
        { archived: 'false', limit: '10' },
        { sort_by: 'name', sort_order: 'asc', limit: '20' },
        { sort_by: 'created_at', sort_order: 'desc', limit: '15' },
      ];

      const filterTest =
        filterTests[Math.floor(Math.random() * filterTests.length)];
      const queryParams = new URLSearchParams(filterTest).toString();

      const filterResponse = http.get(
        `${getApiUrl()}/projects?${queryParams}`,
        {
          headers: createAuthHeaders(token),
          tags: { name: 'projects', operation: 'list_filtered' },
        }
      );

      check(filterResponse, {
        'filtered project listing successful': (r: Response) =>
          r.status === 200,
      });

      console.log(
        `[VU ${__VU}] Project listing successful for user: ${credentials.email}`
      );
    } else {
      console.warn(
        `[VU ${__VU}] Project listing failed for user: ${credentials.email}`
      );
    }

    sleep(Math.random() * 1.5 + 0.5);
  });
}

/**
 * Test project management operations (updates, archiving)
 */
export function testProjectManagement(data: ProjectTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length === 0) {
      console.error(
        `[VU ${__VU}] No authenticated users available for project management`
      );
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const { credentials, token } = data.authenticatedUsers[userIndex];

    console.log(
      `[VU ${__VU}] Testing project management for user: ${credentials.email}`
    );

    // First, create a project to manage
    const projectData = generateTestProject();
    const createResponse = createProject(token, projectData);

    if (createResponse.status !== 201) {
      console.warn(
        `[VU ${__VU}] Could not create project for management testing`
      );
      return;
    }

    const apiResponse = validateApiResponse<{ project: TestProject }>(
      createResponse,
      201
    );
    const project = extractApiData(apiResponse)?.project;

    if (!project?.id) {
      console.warn(`[VU ${__VU}] Created project missing ID`);
      return;
    }

    sleep(0.5); // Brief pause before management operations

    // Test project update
    const updateData = {
      name: `Updated ${project.name}`,
      description: `Updated description for load testing - VU ${__VU}`,
      color: '#ff6b6b',
    };

    const updateResponse = http.patch(
      `${getApiUrl()}/projects/${project.id}`,
      JSON.stringify(updateData),
      {
        headers: createAuthHeaders(token),
        tags: { name: 'projects', operation: 'update' },
      }
    );

    const updateSuccess = check(updateResponse, {
      'project update successful': (r: Response) => r.status === 200,
      'updated project has new data': (r: Response) => {
        const response = validateApiResponse<{ project: TestProject }>(r);
        const updatedProject = extractApiData(response)?.project;
        return updatedProject?.name === updateData.name;
      },
    });

    projectUpdateRate.add(updateSuccess);

    // Test project archiving
    if (updateSuccess) {
      sleep(0.5);

      const archiveResponse = http.patch(
        `${getApiUrl()}/projects/${project.id}`,
        JSON.stringify({ is_archived: true }),
        {
          headers: createAuthHeaders(token),
          tags: { name: 'projects', operation: 'archive' },
        }
      );

      check(archiveResponse, {
        'project archiving successful': (r: Response) => r.status === 200,
      });

      console.log(
        `[VU ${__VU}] Project management successful for: ${project.name}`
      );
    } else {
      console.warn(`[VU ${__VU}] Project update failed for: ${project.name}`);
    }

    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test member management operations
 */
export function testMemberManagement(data: ProjectTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length < 2) {
      console.error(
        `[VU ${__VU}] Need at least 2 users for member management testing`
      );
      return;
    }

    // Select project owner
    const ownerIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const owner = data.authenticatedUsers[ownerIndex];

    // Select a different user as member
    let memberIndex = ownerIndex;
    while (memberIndex === ownerIndex && data.authenticatedUsers.length > 1) {
      memberIndex = Math.floor(Math.random() * data.authenticatedUsers.length);
    }
    const member = data.authenticatedUsers[memberIndex];

    console.log(
      `[VU ${__VU}] Testing member management: owner=${owner.credentials.email}, member=${member.credentials.email}`
    );

    // Create a project as owner
    const projectData = generateTestProject();
    const createResponse = createProject(owner.token, projectData);

    if (createResponse.status !== 201) {
      console.warn(
        `[VU ${__VU}] Could not create project for member management`
      );
      return;
    }

    const apiResponse = validateApiResponse<{ project: TestProject }>(
      createResponse,
      201
    );
    const project = extractApiData(apiResponse)?.project;

    if (!project?.id) {
      console.warn(`[VU ${__VU}] Created project missing ID`);
      return;
    }

    sleep(0.5);

    // Add member to project
    const addMemberResponse = http.post(
      `${getApiUrl()}/projects/${project.id}/members`,
      JSON.stringify({
        email: member.credentials.email,
        role: 'MEMBER',
      }),
      {
        headers: createAuthHeaders(owner.token),
        tags: { name: 'projects', operation: 'add_member' },
      }
    );

    const addMemberSuccess = check(addMemberResponse, {
      'add member successful': (r: Response) => r.status === 201,
    });

    memberManagementRate.add(addMemberSuccess);

    if (addMemberSuccess) {
      sleep(0.5);

      // List project members
      const membersResponse = http.get(
        `${getApiUrl()}/projects/${project.id}/members`,
        {
          headers: createAuthHeaders(owner.token),
          tags: { name: 'projects', operation: 'list_members' },
        }
      );

      check(membersResponse, {
        'list members successful': (r: Response) => r.status === 200,
        'members list includes added member': (r: Response) => {
          const response = validateApiResponse<{
            members: Array<{ user: { email: string } }>;
          }>(r);
          const members = extractApiData(response)?.members;
          return (
            members?.some(m => m.user.email === member.credentials.email) ||
            false
          );
        },
      });

      sleep(0.5);

      // Update member role
      const updateRoleResponse = http.patch(
        `${getApiUrl()}/projects/${project.id}/members/${member.credentials.userId || 'member-id'}`,
        JSON.stringify({ role: 'ADMIN' }),
        {
          headers: createAuthHeaders(owner.token),
          tags: { name: 'projects', operation: 'update_member_role' },
        }
      );

      check(updateRoleResponse, {
        'update member role successful': (r: Response) => r.status === 200,
      });

      // Test member access to project
      const memberProjectResponse = http.get(
        `${getApiUrl()}/projects/${project.id}`,
        {
          headers: createAuthHeaders(member.token),
          tags: { name: 'projects', operation: 'member_access' },
        }
      );

      check(memberProjectResponse, {
        'member can access project': (r: Response) => r.status === 200,
      });

      console.log(
        `[VU ${__VU}] Member management successful for project: ${project.name}`
      );
    } else {
      console.warn(
        `[VU ${__VU}] Failed to add member to project: ${project.name}`
      );
    }

    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Teardown function - runs once after all scenarios complete
 */
export function teardown(data: ProjectTestData): void {
  console.log('Project operations load test completed');
  console.log(`Total authenticated users: ${data.authenticatedUsers.length}`);
  console.log(`Total projects created: ${data.createdProjects.length}`);

  // Log final metrics
  console.log('Project Test Summary:');
  console.log(`- Project creation rate: ${projectCreationRate}`);
  console.log(`- Project listing rate: ${projectListingRate}`);
  console.log(`- Project update rate: ${projectUpdateRate}`);
  console.log(`- Member management rate: ${memberManagementRate}`);
  console.log(`- Overall error rate: ${errorRate}`);
}
