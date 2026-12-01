import { Module } from '@nestjs/common';

import { AuthModule } from 'src/common/basic-module/auth.module';
import { DatabaseModule } from 'src/common/basic-module/database.module';
import { CareerPrefController } from './career-pref.controller';
import { CareerPrefService } from './career-pref.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [CareerPrefController],
  providers: [CareerPrefService],
})
export class CareerPrefModule {}
