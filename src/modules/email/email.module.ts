import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NodemailerEmailService } from './services/nodemailer-email.service';
import { emailConfig } from '@config/email.config';

/**
 * Email module providing email service functionality
 *
 * Features:
 * - Nodemailer implementation with SMTP support
 * - Email template system with Handlebars
 * - Configurable email settings
 * - Support for various email providers
 * - Retry logic and error handling
 */
@Global()
@Module({
  imports: [ConfigModule.forFeature(emailConfig)],
  providers: [
    {
      provide: 'EmailService',
      useClass: NodemailerEmailService,
    },
    NodemailerEmailService,
  ],
  exports: ['EmailService', NodemailerEmailService],
})
export class EmailModule {}
