import { ExecutionContext, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { GoogleStrategy } from './google.strategy';

/** Passport's Google guard, which rejects the request while Google sign-in is not configured. */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  constructor(private configService: ConfigService) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const missing = GoogleStrategy.getMissingEnvVars(this.configService);
    if (missing.length > 0) {
      throw new ServiceUnavailableException(`Google sign-in is not configured: missing ${missing.join(', ')}`);
    }
    return super.canActivate(context);
  }
}
