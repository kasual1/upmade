import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { AuthService } from './auth.service';

const GOOGLE_ENV_VARS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL'] as const;

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  private static readonly logger = new Logger(GoogleStrategy.name);

  /** The Google env vars that are not set. Google sign-in works only when none is missing. */
  static getMissingEnvVars(configService: ConfigService): string[] {
    return GOOGLE_ENV_VARS.filter(name => !configService.get<string>(name));
  }

  constructor(
    private authService: AuthService,
    configService: ConfigService,
  ) {
    const missing = GoogleStrategy.getMissingEnvVars(configService);
    // Without credentials the strategy is registered with placeholders, so the API still starts (e.g. for local
    // development); GoogleAuthGuard rejects the Google endpoints until the env vars are set.
    super({
      clientID: configService.get<string>('GOOGLE_CLIENT_ID') || 'unconfigured',
      clientSecret: configService.get<string>('GOOGLE_CLIENT_SECRET') || 'unconfigured',
      callbackURL: configService.get<string>('GOOGLE_CALLBACK_URL') || 'http://localhost/unconfigured',
      scope: ['email', 'profile'],
    });
    if (missing.length > 0) {
      GoogleStrategy.logger.warn(
        `Google sign-in is not configured: missing ${missing.join(', ')}. ` +
          `The /auth/google endpoints will fail until these env vars are set.`,
      );
    }
  }

  override authorizationParams(): Record<string, string> {
    return { prompt: 'select_account' };
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: VerifyCallback,
  ): Promise<void> {
    const user = await this.authService.validateGoogleUser({
      googleId: profile.id,
      email: profile.emails[0].value,
      name: profile.displayName,
      picture: profile.photos?.[0]?.value ?? null,
    });
    done(null, user);
  }
}
