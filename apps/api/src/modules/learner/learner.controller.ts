import {
  Body,
  Controller,
  Get,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { ZodValidationPipe } from 'src/middleware/zod-validation.pipe';
import { learnerPutSchema, type LearnerPut, type LearnerRecord } from './learner.dto';
import { LearnerService } from './learner.service';

/* 학습 화면의 회원별 기록 — 역할 · 해본 것 · 개념 진도 · 맞춤 경로 · 케이스 실습 체크.
   로그인한 본인 것만 읽고 쓴다 (사용자 id 는 토큰에서만 가져온다). */
@Controller('me/learner')
@ApiTags('Learner')
@UseGuards(AuthGuard('jwt'))
@ApiBearerAuth('access-token')
export class LearnerController {
  constructor(private readonly learnerService: LearnerService) {}

  private userId(req: Request): string {
    const id = String((req as Request & { user?: { id?: string } }).user?.id ?? '').trim();
    if (!id) throw new UnauthorizedException('Invalid authentication context.');
    return id;
  }

  @Get()
  @ApiOperation({ summary: 'My saved learning record' })
  get(@Req() req: Request): Promise<LearnerRecord> {
    return this.learnerService.get(this.userId(req));
  }

  @Put()
  @ApiOperation({ summary: 'Replace my learning record' })
  put(
    @Body(new ZodValidationPipe(learnerPutSchema)) body: LearnerPut,
    @Req() req: Request,
  ): Promise<LearnerRecord> {
    return this.learnerService.put(this.userId(req), body.state);
  }
}
