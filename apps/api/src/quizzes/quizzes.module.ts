import { Module } from '@nestjs/common';
import { StudentQuizzesController, TeacherQuizzesController } from './quizzes.controller.js';
import { QuizzesService } from './quizzes.service.js';

@Module({
  controllers: [TeacherQuizzesController, StudentQuizzesController],
  providers: [QuizzesService],
})
export class QuizzesModule {}
