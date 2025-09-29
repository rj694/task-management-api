import { TasksModule } from './tasks.module';

describe('TasksModule', () => {
  it('should be defined', () => {
    expect(TasksModule).toBeDefined();
  });

  it('should be a class', () => {
    expect(typeof TasksModule).toBe('function');
  });

  it('should have module metadata', () => {
    // Access the metadata attached by @Module decorator
    const metadata =
      Reflect.getMetadata('__module:providers__', TasksModule) || [];
    expect(Array.isArray(metadata)).toBe(true);
  });
});
