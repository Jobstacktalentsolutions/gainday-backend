import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotificationsService } from './notifications.service';
import { AdminNotificationsService } from './admin-notifications.service';
import { CandidateNotificationsService } from './candidate-notifications.service';
import { CandidateNotificationsController } from './candidate-notifications.controller';
import { EmailPreferencesController } from './email-preferences.controller';
import { NotificationPreferencesService } from './notification-preferences.service';
import { EmailService } from './email.service';
import { EmailQueueService } from './email-queue.service';
import { EmailProcessor } from './email.processor';

@Module({
  imports: [BullModule.registerQueue({ name: 'email' })],
  controllers: [CandidateNotificationsController, EmailPreferencesController],
  providers: [
    NotificationsService,
    AdminNotificationsService,
    CandidateNotificationsService,
    NotificationPreferencesService,
    EmailService,
    EmailQueueService,
    EmailProcessor,
  ],
  exports: [
    NotificationsService,
    AdminNotificationsService,
    CandidateNotificationsService,
    NotificationPreferencesService,
    EmailService,
    EmailQueueService,
  ],
})
export class NotificationsModule {}
