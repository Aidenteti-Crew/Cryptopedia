import { Module } from '@nestjs/common';

import { AuthModule } from 'src/common/basic-module/auth.module';
import { DatabaseModule } from 'src/common/basic-module/database.module';
import {
  EventAttendanceController,
  EventReviewsController,
} from './event-attendance.controller';
import { EventAttendanceService } from './event-attendance.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [EventAttendanceController, EventReviewsController],
  providers: [EventAttendanceService],
})
export class EventAttendanceModule {}
