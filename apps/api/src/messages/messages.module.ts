import { Module } from '@nestjs/common';
import { MessageBus } from './message-bus.js';
import { MessageFilesService } from './message-files.service.js';
import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';
import { MessagingAccess } from './messaging-access.js';

@Module({
  controllers: [MessagesController],
  providers: [MessageBus, MessagingAccess, MessagesService, MessageFilesService],
})
export class MessagesModule {}
