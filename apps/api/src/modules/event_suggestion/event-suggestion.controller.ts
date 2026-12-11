import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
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
  approveBodySchema,
  suggestBodySchema,
  type ApproveBody,
  type PendingSuggestion,
  type SuggestBody,
} from './event-suggestion.dto';
import { EventSuggestionService, type SuggestionPreview } from './event-suggestion.service';

function userId(req: Request): string {
  const id = String((req as Request & { user?: { id?: string } }).user?.id ?? '').trim();
  if (!id) throw new UnauthorizedException('Invalid authentication context.');
  return id;
}

/* 회원 — 행사 링크 제안. 로그인한 회원만 (사용자 id 는 토큰에서만) */
@Controller('event-suggestions')
@ApiTags('EventSuggestions')
@UseGuards(AuthGuard('jwt'))
@ApiBearerAuth('access-token')
export class EventSuggestionController {
  constructor(private readonly service: EventSuggestionService) {}

  @Post()
  @ApiOperation({ summary: 'Suggest an event by its link' })
  suggest(
    @Body(new ZodValidationPipe(suggestBodySchema)) body: SuggestBody,
    @Req() req: Request,
  ): Promise<{ id: string }> {
    return this.service.suggest(userId(req), body.url);
  }
}

/* 관리자 — 확인 전 제안 보기 · 승인(행사로 올림) · 거부(삭제). 경로마다 ADMIN */
@Controller('admin/event-suggestions')
@ApiTags('EventSuggestions (Admin)')
@ApiBearerAuth('access-token')
export class EventSuggestionAdminController {
  constructor(private readonly service: EventSuggestionService) {}

  @Get()
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Suggestions waiting for review (no member details)' })
  async pending(): Promise<{ items: PendingSuggestion[] }> {
    return { items: await this.service.pending() };
  }

  @Get(':id/preview')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Read the suggested link safely and prefill the approval form' })
  preview(@Param('id', new ParseUUIDPipe()) id: string): Promise<SuggestionPreview> {
    return this.service.preview(id);
  }

  @Post(':id/approve')
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Publish a suggestion as an event' })
  approve(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(approveBodySchema)) body: ApproveBody,
    @Req() req: Request,
  ): Promise<{ eventId: string }> {
    return this.service.approve(id, body, userId(req));
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: '[ADMIN] Reject (delete) a suggestion' })
  async reject(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.service.reject(id);
  }
}
