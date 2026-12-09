import { Module } from '@nestjs/common';

import { AuthModule } from 'src/common/basic-module/auth.module';
import { DatabaseModule } from 'src/common/basic-module/database.module';
import { LearnerController } from './learner.controller';
import { LearnerService } from './learner.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [LearnerController],
  providers: [LearnerService],
})
export class LearnerModule {}
