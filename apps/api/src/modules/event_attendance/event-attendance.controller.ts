import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { ZodValidationPipe } from 'src/middleware/zod-validation.pipe';
import {
  attendancePutSchema,
  eventIdSchema,
  reviewCountIdsSchema,
  type Attendance,
  type AttendanceList,
  type AttendancePut,
  type PublicReviews,
  type ReviewCounts,
} from './event-attendance.dto';
import { EventAttendanceService } from './event-attendance.service';

/* 행사 참석 체크 · 후기 — 로그인한 본인 것만 읽고 쓴다 (사용자 id 는 토큰에서만 가져온다) */
@Controller('me/event-attendance')
@ApiTags('EventAttendance')
@UseGuards(AuthGuard('jwt'))
@ApiBearerAuth('access-token')
export class EventAttendanceController {
  constructor(private readonly service: EventAttendanceService) {}

  private userId(req: Request): string {
    const id = String((req as Request & { user?: { id?: string } }).user?.id ?? '').trim();
    if (!id) throw new UnauthorizedException('Invalid authentication context.');
    return id;
  }

  @Get()
  @ApiOperation({ summary: 'Events I attended, with my reviews' })
  async list(@Req() req: Request): Promise<AttendanceList> {
    return { items: await this.service.list(this.userId(req)) };
  }

  @Put(':eventId')
  @ApiOperation({ summary: 'Mark an event as attended; optionally save or clear my review' })
  attend(
    @Param('eventId', new ZodValidationPipe(eventIdSchema)) eventId: string,
    @Body(new ZodValidationPipe(attendancePutSchema)) body: AttendancePut,
    @Req() req: Request,
  ): Promise<Attendance> {
    return this.service.attend(this.userId(req), eventId, body);
  }

  @Delete(':eventId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove my attendance and review for an event' })
  async unattend(
    @Param('eventId', new ZodValidationPipe(eventIdSchema)) eventId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.service.unattend(this.userId(req), eventId);
  }
}

/* 행사 상세의 공개 후기 — 로그인 없이 누구나. 이름·아쉬웠던 점은 내보내지 않는다 */
@Controller('events')
@ApiTags('EventAttendance')
export class EventReviewsController {
  constructor(private readonly service: EventAttendanceService) {}

  @Get('review-counts')
  @ApiOperation({ summary: 'Public review counts by feeling for several events (?ids=a,b)' })
  reviewCounts(
    @Query('ids', new ZodValidationPipe(reviewCountIdsSchema)) ids: string[],
  ): Promise<ReviewCounts> {
    return this.service.reviewCounts(ids);
  }

  @Get(':eventId/reviews')
  @ApiOperation({ summary: 'Public reviews of an event (anonymous)' })
  reviews(
    @Param('eventId', new ZodValidationPipe(eventIdSchema)) eventId: string,
  ): Promise<PublicReviews> {
    return this.service.publicReviews(eventId);
  }
}
