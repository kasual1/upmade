import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChatController } from './chat.controller';
import { ChatRateLimiter } from './chat-rate-limiter';
import { ClaudeService } from './claude.service';

@Module({
  imports: [AuthModule],
  controllers: [ChatController],
  providers: [ClaudeService, ChatRateLimiter],
})
export class ChatModule {}
