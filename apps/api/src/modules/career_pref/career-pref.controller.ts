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
import {
  careerPrefsPatchSchema,
  type CareerPrefs,
  type CareerPrefsPatch,
} from './career-pref.dto';
import { CareerPrefService } from './career-pref.service';

/* 채용 화면의 회원별 저장값 — 별표 공고 · 채용 목록 조건 · 마이 페이지 기본 조건.
   로그인한 본인 것만 읽고 쓴다 (사용자 id 는 토큰에서만 가져온다). */
@Controller('me/career-prefs')
@ApiTags('CareerPrefs')
@UseGuards(AuthGuard('jwt'))
@ApiBearerAuth('access-token')
export class CareerPrefController {
  constructor(private readonly careerPrefService: CareerPrefService) {}

  private userId(req: Request): string {
    const id = String(
      (req as Request & { user?: { id?: string } }).user?.id ?? '',
    ).trim();
    if (!id) throw new UnauthorizedException('Invalid authentication context.');
    return id;
  }

  @Get()
  @ApiOperation({ summary: 'My saved career stars and conditions' })
  get(@Req() req: Request): Promise<CareerPrefs> {
    return this.careerPrefService.get(this.userId(req));
  }

  @Put()
  @ApiOperation({ summary: 'Save only the given career stars / conditions' })
  put(
    @Body(new ZodValidationPipe(careerPrefsPatchSchema)) patch: CareerPrefsPatch,
    @Req() req: Request,
  ): Promise<CareerPrefs> {
    return this.careerPrefService.update(this.userId(req), patch);
  }
}
