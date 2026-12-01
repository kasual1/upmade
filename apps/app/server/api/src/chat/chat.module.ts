import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChatController } from './chat.controller';
import { ChatRateLimiter } from './chat-rate-limiter';
import { GeminiService } from './gemini.service';

@Module({
  imports: [AuthModule],
  controllers: [ChatController],
  providers: [GeminiService, ChatRateLimiter],
})
export class ChatModule {}
