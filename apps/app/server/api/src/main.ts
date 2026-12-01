import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import cookieParser from 'cookie-parser';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Chat requests carry the whole conversation, tool schemas and pasted images.
  app.useBodyParser('json', { limit: '10mb' });
  app.use(cookieParser());
  // The API sits behind nginx: req.ip is the client's address from X-Forwarded-For (used to rate-limit guest chats).
  app.set('trust proxy', 1);
  app.enableCors({
    origin: process.env.CLIENT_URL || 'http://localhost:4200',
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
