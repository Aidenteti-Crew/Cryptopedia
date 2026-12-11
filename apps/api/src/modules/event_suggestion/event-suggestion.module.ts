import { Module } from '@nestjs/common';

import { AuthModule } from 'src/common/basic-module/auth.module';
import { DatabaseModule } from 'src/common/basic-module/database.module';
import {
  EventSuggestionAdminController,
  EventSuggestionController,
} from './event-suggestion.controller';
import { EventSuggestionService } from './event-suggestion.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [EventSuggestionController, EventSuggestionAdminController],
  providers: [EventSuggestionService],
})
export class EventSuggestionModule {}
