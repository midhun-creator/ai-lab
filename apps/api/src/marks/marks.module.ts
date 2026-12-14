import { Module } from '@nestjs/common';
import { CourseMarksService } from './course-marks.service.js';

@Module({
  providers: [CourseMarksService],
  exports: [CourseMarksService],
})
export class MarksModule {}
