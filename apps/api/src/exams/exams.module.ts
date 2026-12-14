import { Module } from '@nestjs/common';
import { ExamAuthoringService } from './exam-authoring.service.js';
import { ExamResultsService } from './exam-results.service.js';
import { ExamTakingService } from './exam-taking.service.js';
import { StudentExamsController, TeacherExamsController } from './exams.controller.js';

@Module({
  controllers: [TeacherExamsController, StudentExamsController],
  providers: [ExamAuthoringService, ExamTakingService, ExamResultsService],
})
export class ExamsModule {}
