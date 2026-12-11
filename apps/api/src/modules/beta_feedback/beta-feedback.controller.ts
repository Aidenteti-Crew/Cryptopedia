import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { Roles } from 'src/common/decorators/roles.decorator';
import { Role } from 'src/common/role';
import { RolesGuard } from 'src/middleware/roles.guard';
import { ZodValidationPipe } from 'src/middleware/zod-validation.pipe';
import {
  feedbackBodySchema,
  feedbackListQuerySchema,
  feedbackStatusSchema,
  type FeedbackBody,
  type FeedbackItem,
} from './beta-feedback.dto';
import { BetaFeedbackService } from './beta-feedback.service';

type WithUser = Request & { user?: { id?: string } };

/* 베타 의견 받기 — 로그인한 회원만 (12/12 결정). 회원은 토큰에서만 가져온다 */
@Controller('feedback')
@ApiTags('BetaFeedback')
@ApiBearerAuth('access-token')
export class BetaFeedbackController {
  constructor(private readonly service: BetaFeedbackService) {}

  @Post()
  @HttpCode(204)
  @UseGuards(AuthGuard('jwt'))
  @ApiOperation({ summary: 'Send beta feedback (signed-in members)' })
  async create(
    @Body(new ZodValidationPipe(feedbackBodySchema)) body: FeedbackBody,
    @Req() req: WithUser,
  ): Promise<void> {
    const userId = String(req.user?.id ?? '').trim();
    if (!userId) throw new UnauthorizedException('Invalid authentication context.');
    // 사람에게 안 보이는 칸이 채워졌으면 자동 스팸 — 성공처럼 답하고 저장하지 않는다
    if (body.website) return;
    await this.service.create(body, userId);
  }
}

/* 관리자 — 받은 의견 보기 · 처리 완료 표시 · 삭제. 경로마다 ADMIN */
@Controller('admin/feedback')
@ApiTags('BetaFeedback (Admin)')
@ApiBearerAuth('access-token')
export class BetaFeedbackAdminController {
  constructor(private readonly service: BetaFeedbackService) {}

  @Get()
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Beta feedback, newest first (?status=NEW|DONE|ALL)' })
  list(
    @Query(new ZodValidationPipe(feedbackListQuerySchema)) query: { status: 'NEW' | 'DONE' | 'ALL' },
  ): Promise<{ items: FeedbackItem[]; counts: Record<'NEW' | 'DONE', number> }> {
    return this.service.list(query.status);
  }

  @Patch(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Mark feedback done / new' })
  async setStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(feedbackStatusSchema)) body: { status: 'NEW' | 'DONE' },
    @Req() req: WithUser,
  ): Promise<void> {
    const adminId = String(req.user?.id ?? '').trim();
    if (!adminId) throw new UnauthorizedException('Invalid authentication context.');
    await this.service.setStatus(id, body.status, adminId);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Delete feedback' })
  async remove(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.service.remove(id);
  }
}
