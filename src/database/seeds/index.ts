import { PrismaClient, User, Project } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

/**
 * Database seeder for populating development and demo data
 *
 * Creates a realistic dataset with:
 * - Multiple users with different roles
 * - Projects with various team configurations
 * - Tasks in different states
 * - Recurring task patterns
 * - Activity logs
 */
async function main() {
  console.log('🌱 Starting database seed...');

  try {
    // Clean existing data
    console.log('🧹 Cleaning existing data...');
    await cleanDatabase();

    // Create users
    console.log('👥 Creating users...');
    const users = await createUsers();

    // Create projects
    console.log('📁 Creating projects...');
    const projects = await createProjects(users);

    // Create tasks
    console.log('✅ Creating tasks...');
    await createTasks(projects, users);

    // Create recurring task patterns
    console.log('🔄 Creating recurring task patterns...');
    await createRecurringPatterns(projects, users);

    // Create tags
    console.log('🏷️ Creating tags...');
    await createTags();

    // Create activity logs
    console.log('📊 Creating activity logs...');
    await createActivityLogs(users, projects);

    console.log('✨ Database seeded successfully!');
  } catch (error) {
    console.error('❌ Error seeding database:', error);
    throw error;
  }
}

async function cleanDatabase() {
  // Delete in correct order to respect foreign key constraints
  await prisma.activity.deleteMany();
  await prisma.taskTag.deleteMany();
  await prisma.tag.deleteMany();
  await prisma.taskComment.deleteMany();
  await prisma.task.deleteMany();
  await prisma.recurringTaskPattern.deleteMany();
  await prisma.taskTemplate.deleteMany();
  await prisma.projectMember.deleteMany();
  await prisma.project.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.oAuthAccount.deleteMany();
  await prisma.user.deleteMany();
}

async function createUsers() {
  const password = await argon2.hash('SecurePassword123!');

  const users = await Promise.all([
    // Admin user
    prisma.user.create({
      data: {
        email: 'admin@taskmanager.com',
        username: 'admin',
        first_name: 'Admin',
        last_name: 'User',
        password,
        is_verified: true,
        is_active: true,
        email_notifications_enabled: true,
        notification_frequency: 'INSTANT',
      },
    }),

    // Regular users
    prisma.user.create({
      data: {
        email: 'john.doe@example.com',
        username: 'johndoe',
        first_name: 'John',
        last_name: 'Doe',
        password,
        is_verified: true,
        is_active: true,
        email_notifications_enabled: true,
        notification_frequency: 'DAILY',
        daily_summary_time: '09:00',
      },
    }),

    prisma.user.create({
      data: {
        email: 'jane.smith@example.com',
        username: 'janesmith',
        first_name: 'Jane',
        last_name: 'Smith',
        password,
        is_verified: true,
        is_active: true,
        email_notifications_enabled: true,
        notification_frequency: 'WEEKLY',
      },
    }),

    prisma.user.create({
      data: {
        email: 'bob.wilson@example.com',
        username: 'bobwilson',
        first_name: 'Bob',
        last_name: 'Wilson',
        password,
        is_verified: true,
        is_active: true,
        email_notifications_enabled: false,
      },
    }),

    // Unverified user
    prisma.user.create({
      data: {
        email: 'newuser@example.com',
        username: 'newuser',
        first_name: 'New',
        last_name: 'User',
        password,
        is_verified: false,
        is_active: true,
      },
    }),
  ]);

  console.log(`✅ Created ${users.length} users`);
  return users;
}

async function createProjects(users: User[]) {
  const [admin, john, jane, bob] = users;
  if (!admin || !john || !jane || !bob) {
    throw new Error('Required users not found');
  }

  const projects = await Promise.all([
    // Admin's project with all members
    prisma.project.create({
      data: {
        name: 'Company Website Redesign',
        description:
          'Complete redesign of the company website with modern UI/UX',
        color: '#3b82f6',
        owner_id: admin.id,
        members: {
          create: [
            { user_id: john.id, role: 'ADMIN' },
            { user_id: jane.id, role: 'MEMBER' },
            { user_id: bob.id, role: 'VIEWER' },
          ],
        },
      },
      include: { members: true },
    }),

    // John's personal project
    prisma.project.create({
      data: {
        name: 'Personal Task Tracker',
        description: 'Personal productivity tracking system',
        color: '#10b981',
        owner_id: john.id,
      },
      include: { members: true },
    }),

    // Jane's team project
    prisma.project.create({
      data: {
        name: 'Mobile App Development',
        description: 'Native mobile application for iOS and Android',
        color: '#f59e0b',
        owner_id: jane.id,
        members: {
          create: [
            { user_id: john.id, role: 'MEMBER' },
            { user_id: bob.id, role: 'MEMBER' },
          ],
        },
      },
      include: { members: true },
    }),

    // Archived project
    prisma.project.create({
      data: {
        name: 'Legacy System Migration',
        description: 'Migration from old system to new infrastructure',
        color: '#6b7280',
        owner_id: admin.id,
        is_archived: true,
        members: {
          create: [{ user_id: john.id, role: 'ADMIN' }],
        },
      },
      include: { members: true },
    }),
  ]);

  console.log(`✅ Created ${projects.length} projects`);
  return projects;
}

async function createTasks(projects: Project[], users: User[]) {
  const [admin, john, jane, bob] = users;
  const [websiteProject, personalProject, mobileProject] = projects;
  if (!admin || !john || !jane || !bob) {
    throw new Error('Required users not found');
  }
  if (!websiteProject || !personalProject || !mobileProject) {
    throw new Error('Required projects not found');
  }

  const tasks = await Promise.all([
    // Website project tasks
    prisma.task.create({
      data: {
        title: 'Design homepage mockup',
        description: 'Create initial mockup designs for the new homepage',
        status: 'COMPLETED',
        priority: 'HIGH',
        position: 1,
        project_id: websiteProject.id,
        creator_id: admin.id,
        assignee_id: jane.id,
        completed_at: new Date('2025-08-25'),
      },
    }),

    prisma.task.create({
      data: {
        title: 'Implement responsive navigation',
        description: 'Build responsive navigation menu with mobile support',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        position: 2,
        project_id: websiteProject.id,
        creator_id: admin.id,
        assignee_id: john.id,
        due_date: new Date('2025-09-05'),
      },
    }),

    prisma.task.create({
      data: {
        title: 'Set up CI/CD pipeline',
        description: 'Configure automated deployment pipeline',
        status: 'TODO',
        priority: 'MEDIUM',
        position: 3,
        project_id: websiteProject.id,
        creator_id: john.id,
        assignee_id: john.id,
        due_date: new Date('2025-09-10'),
      },
    }),

    prisma.task.create({
      data: {
        title: 'Write content for About page',
        description: 'Create compelling content for the About Us section',
        status: 'IN_REVIEW',
        priority: 'MEDIUM',
        position: 4,
        project_id: websiteProject.id,
        creator_id: jane.id,
        assignee_id: bob.id,
        due_date: new Date('2025-09-01'),
      },
    }),

    prisma.task.create({
      data: {
        title: 'Performance optimization',
        description: 'Optimise page load times and implement lazy loading',
        status: 'TODO',
        priority: 'LOW',
        position: 5,
        project_id: websiteProject.id,
        creator_id: admin.id,
        due_date: new Date('2025-09-15'),
      },
    }),

    // Personal project tasks
    prisma.task.create({
      data: {
        title: 'Weekly review',
        description: 'Review accomplishments and plan next week',
        status: 'TODO',
        priority: 'HIGH',
        position: 1,
        project_id: personalProject.id,
        creator_id: john.id,
        assignee_id: john.id,
        due_date: new Date('2025-09-01'),
      },
    }),

    prisma.task.create({
      data: {
        title: 'Learn TypeScript advanced patterns',
        description: 'Study decorators, generics, and advanced types',
        status: 'IN_PROGRESS',
        priority: 'MEDIUM',
        position: 2,
        project_id: personalProject.id,
        creator_id: john.id,
        assignee_id: john.id,
      },
    }),

    // Mobile project tasks
    prisma.task.create({
      data: {
        title: 'Set up React Native project',
        description: 'Initialize React Native project with TypeScript',
        status: 'COMPLETED',
        priority: 'URGENT',
        position: 1,
        project_id: mobileProject.id,
        creator_id: jane.id,
        assignee_id: jane.id,
        completed_at: new Date('2025-08-20'),
      },
    }),

    prisma.task.create({
      data: {
        title: 'Implement authentication flow',
        description: 'Build login, registration, and password reset screens',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        position: 2,
        project_id: mobileProject.id,
        creator_id: jane.id,
        assignee_id: john.id,
        due_date: new Date('2025-09-03'),
      },
    }),

    prisma.task.create({
      data: {
        title: 'Design app icon and splash screen',
        description: 'Create branded app icon and loading screen',
        status: 'TODO',
        priority: 'MEDIUM',
        position: 3,
        project_id: mobileProject.id,
        creator_id: jane.id,
        assignee_id: bob.id,
        due_date: new Date('2025-09-08'),
      },
    }),

    // Overdue task
    prisma.task.create({
      data: {
        title: 'Submit app to app stores',
        description:
          'Prepare and submit app to Apple App Store and Google Play',
        status: 'TODO',
        priority: 'URGENT',
        position: 4,
        project_id: mobileProject.id,
        creator_id: jane.id,
        due_date: new Date('2025-08-15'), // Overdue
      },
    }),
  ]);

  // Add some task comments
  await prisma.taskComment.createMany({
    data: [
      {
        content: 'Great progress on this!',
        task_id: tasks[0].id,
        user_id: admin.id,
      },
      {
        content: 'Need help with the mobile menu implementation',
        task_id: tasks[1].id,
        user_id: john.id,
      },
      {
        content: 'I can help with that',
        task_id: tasks[1].id,
        user_id: jane.id,
      },
    ],
  });

  console.log(`✅ Created ${tasks.length} tasks with comments`);
  return tasks;
}

async function createRecurringPatterns(projects: Project[], users: User[]) {
  const [admin, john] = users;
  const [websiteProject, personalProject] = projects;
  if (!admin || !john) {
    throw new Error('Required users not found');
  }
  if (!websiteProject || !personalProject) {
    throw new Error('Required projects not found');
  }

  const patterns = await Promise.all([
    // Daily standup for website project
    prisma.recurringTaskPattern.create({
      data: {
        name: 'Daily Standup',
        description: 'Daily team sync meeting',
        title: 'Daily standup meeting',
        task_description: 'Team sync to discuss progress and blockers',
        priority: 'MEDIUM',
        recurrence_type: 'DAILY',
        interval_value: 1,
        time_of_day: '09:30',
        starts_at: new Date('2025-09-01'),
        project_id: websiteProject.id,
        created_by_id: admin.id,
        assignee_id: admin.id,
        auto_assign: true,
        days_until_due: 0,
        is_active: true,
      },
    }),

    // Weekly review for personal project
    prisma.recurringTaskPattern.create({
      data: {
        name: 'Weekly Review',
        description: 'Weekly personal productivity review',
        title: 'Weekly review and planning',
        task_description: 'Review achievements and plan next week',
        priority: 'HIGH',
        recurrence_type: 'WEEKLY',
        interval_value: 1,
        days_of_week: [1], // Monday
        time_of_day: '18:00',
        starts_at: new Date('2025-09-01'),
        project_id: personalProject.id,
        created_by_id: john.id,
        assignee_id: john.id,
        auto_assign: true,
        days_until_due: 1,
        is_active: true,
      },
    }),

    // Monthly report
    prisma.recurringTaskPattern.create({
      data: {
        name: 'Monthly Progress Report',
        description: 'Monthly project status report',
        title: 'Prepare monthly progress report',
        task_description:
          'Compile project metrics and progress for stakeholders',
        priority: 'HIGH',
        recurrence_type: 'MONTHLY',
        interval_value: 1,
        day_of_month: 28,
        time_of_day: '10:00',
        starts_at: new Date('2025-09-01'),
        project_id: websiteProject.id,
        created_by_id: admin.id,
        days_until_due: 3,
        is_active: true,
      },
    }),
  ]);

  console.log(`✅ Created ${patterns.length} recurring task patterns`);
  return patterns;
}

async function createTags() {
  const tags = await prisma.tag.createMany({
    data: [
      { name: 'bug', color: '#ef4444' },
      { name: 'feature', color: '#10b981' },
      { name: 'enhancement', color: '#3b82f6' },
      { name: 'documentation', color: '#6b7280' },
      { name: 'urgent', color: '#f59e0b' },
      { name: 'design', color: '#8b5cf6' },
      { name: 'backend', color: '#0ea5e9' },
      { name: 'frontend', color: '#ec4899' },
      { name: 'testing', color: '#14b8a6' },
      { name: 'deployment', color: '#64748b' },
    ],
  });

  console.log(`✅ Created ${tags.count} tags`);
  return tags;
}

async function createActivityLogs(users: User[], projects: Project[]) {
  const [admin, john, jane] = users;
  const [websiteProject, personalProject, mobileProject] = projects;
  if (!admin || !john || !jane) {
    throw new Error('Required users not found');
  }
  if (!websiteProject || !personalProject || !mobileProject) {
    throw new Error('Required projects not found');
  }

  const activities = await prisma.activity.createMany({
    data: [
      {
        type: 'USER_REGISTERED',
        description: 'User registered',
        user_id: admin.id,
        metadata: { method: 'email' },
        created_at: new Date('2025-08-01'),
      },
      {
        type: 'PROJECT_CREATED',
        description: 'Created project "Company Website Redesign"',
        user_id: admin.id,
        project_id: websiteProject.id,
        metadata: { project_name: 'Company Website Redesign' },
        created_at: new Date('2025-08-10'),
      },
      {
        type: 'PROJECT_MEMBER_ADDED',
        description: 'Added John Doe to project',
        user_id: admin.id,
        project_id: websiteProject.id,
        metadata: { member_name: 'John Doe', role: 'ADMIN' },
        created_at: new Date('2025-08-11'),
      },
      {
        type: 'TASK_CREATED',
        description: 'Created task "Design homepage mockup"',
        user_id: admin.id,
        project_id: websiteProject.id,
        metadata: { task_title: 'Design homepage mockup' },
        created_at: new Date('2025-08-15'),
      },
      {
        type: 'TASK_ASSIGNED',
        description: 'Assigned task to Jane Smith',
        user_id: admin.id,
        project_id: websiteProject.id,
        metadata: { assignee: 'Jane Smith' },
        created_at: new Date('2025-08-15'),
      },
      {
        type: 'TASK_COMPLETED',
        description: 'Completed task "Design homepage mockup"',
        user_id: jane.id,
        project_id: websiteProject.id,
        metadata: { task_title: 'Design homepage mockup' },
        created_at: new Date('2025-08-25'),
      },
      {
        type: 'PROJECT_CREATED',
        description: 'Created project "Personal Task Tracker"',
        user_id: john.id,
        project_id: personalProject.id,
        metadata: { project_name: 'Personal Task Tracker' },
        created_at: new Date('2025-08-12'),
      },
      {
        type: 'PROJECT_CREATED',
        description: 'Created project "Mobile App Development"',
        user_id: jane.id,
        project_id: mobileProject.id,
        metadata: { project_name: 'Mobile App Development' },
        created_at: new Date('2025-08-13'),
      },
    ],
  });

  console.log(`✅ Created ${activities.count} activity logs`);
  return activities;
}

// Run the seeder
main()
  .catch(e => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
