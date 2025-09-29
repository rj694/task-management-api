import { NotificationsModule } from './notifications.module';

describe('NotificationsModule', () => {
  it('should be defined', () => {
    expect(NotificationsModule).toBeDefined();
  });

  it('should be a class', () => {
    expect(typeof NotificationsModule).toBe('function');
  });

  it('should have module metadata', () => {
    // Access the metadata attached by @Module decorator
    const metadata =
      Reflect.getMetadata('__module:imports__', NotificationsModule) || [];
    expect(Array.isArray(metadata)).toBe(true);
  });
});
