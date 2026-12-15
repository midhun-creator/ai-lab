import { Module } from '@nestjs/common';
import { MarksModule } from '../marks/marks.module.js';
import { AttendanceExportService } from './attendance-export.service.js';
import { AttendanceService } from './attendance.service.js';
import { ClassManageService } from './class-manage.service.js';
import { ContentService } from './content.service.js';
import { ReviewService } from './review.service.js';
import { TeacherAssignmentsService } from './teacher-assignments.service.js';
import { TeacherController } from './teacher.controller.js';
import { WorkspaceController } from './workspace.controller.js';
import { WorkspaceService } from './workspace.service.js';

@Module({
  imports: [MarksModule],
  controllers: [TeacherController, WorkspaceController],
  providers: [
    TeacherAssignmentsService,
    ReviewService,
    WorkspaceService,
    ContentService,
    AttendanceService,
    AttendanceExportService,
    ClassManageService,
  ],
})
export class TeachingModule {}
