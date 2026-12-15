import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { AdminController } from './admin.controller.js';
import { AdminCoursesService } from './admin-courses.service.js';
import { AdminOversightService } from './admin-oversight.service.js';
import { AdminPeopleService } from './admin-people.service.js';
import { AdminStructureService } from './admin-structure.service.js';
import { AdminSystemService } from './admin-system.service.js';

/** The admin console (docs/admin.md). */
@Module({
  imports: [AuthModule, StorageModule],
  controllers: [AdminController],
  providers: [
    AdminPeopleService,
    AdminStructureService,
    AdminCoursesService,
    AdminOversightService,
    AdminSystemService,
  ],
})
export class AdminModule {}
