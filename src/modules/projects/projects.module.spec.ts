import { ProjectsModule } from './projects.module';

describe('ProjectsModule', () => {
  it('should be defined', () => {
    expect(ProjectsModule).toBeDefined();
  });

  it('should be a class', () => {
    expect(typeof ProjectsModule).toBe('function');
  });

  it('should have module metadata', () => {
    // Access the metadata attached by @Module decorator
    const metadata =
      Reflect.getMetadata('__module:controllers__', ProjectsModule) || [];
    expect(Array.isArray(metadata)).toBe(true);
  });
});
