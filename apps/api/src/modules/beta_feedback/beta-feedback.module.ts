import { Module } from '@nestjs/common';

import { AuthModule } from 'src/common/basic-module/auth.module';
import { DatabaseModule } from 'src/common/basic-module/database.module';
import { BetaFeedbackAdminController, BetaFeedbackController } from './beta-feedback.controller';
import { BetaFeedbackService } from './beta-feedback.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [BetaFeedbackController, BetaFeedbackAdminController],
  providers: [BetaFeedbackService],
})
export class BetaFeedbackModule {}
