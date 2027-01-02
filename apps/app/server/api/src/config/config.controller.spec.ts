import type { ConfigService } from '@nestjs/config';
import { ConfigController } from './config.controller';

function publicConfig(env: Record<string, string | undefined>) {
  const config = { get: (name: string) => env[name] };
  return new ConfigController(
    config as unknown as ConfigService,
  ).getPublicConfig();
}

describe('ConfigController', () => {
  it('leaves the widgets off until they are turned on', () => {
    // docker compose passes a variable that is not set as an empty string.
    for (const value of [undefined, '', ' ', 'false', '0', 'off']) {
      expect(publicConfig({ WIDGETS_ENABLED: value })).toMatchObject({
        widgetsEnabled: false,
      });
    }
  });

  it('turns the widgets on', () => {
    for (const value of ['true', 'TRUE', ' true ', '1', 'yes', 'on']) {
      expect(publicConfig({ WIDGETS_ENABLED: value })).toMatchObject({
        widgetsEnabled: true,
      });
    }
  });

  it('does not turn the chat on with the widgets', () => {
    expect(publicConfig({ WIDGETS_ENABLED: 'true' })).toMatchObject({
      chatEnabled: false,
    });
    expect(publicConfig({ ANTHROPIC_API_KEY: 'key' })).toMatchObject({
      chatEnabled: true,
      widgetsEnabled: false,
    });
  });
});
