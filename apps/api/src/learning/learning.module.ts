import { Module } from '@nestjs/common';
import { MarksModule } from '../marks/marks.module.js';
import { NotificationsController, StudentController } from './student.controller.js';
import { StudentContextLoader } from './student-context.js';
import { StudentService } from './student.service.js';
import { TutorService } from './tutor.service.js';

@Module({
  imports: [MarksModule],
  controllers: [StudentController, NotificationsController],
  providers: [StudentService, StudentContextLoader, TutorService],
})
export class LearningModule {}
