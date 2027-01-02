import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Controller('config')
export class ConfigController {
  constructor(private readonly config: ConfigService) {}

  @Get()
  getPublicConfig() {
    const base = (this.config.get<string>('R2_PUBLIC_BASE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
    return {
      // Only for clients built before assets were loaded via GET /assets/:id (the service worker can
      // keep serving such a build for a while); current clients don't read it.
      assetBaseUrl: base,
      // Whether POST /chat can reach a model, i.e. whether the client shows the chat box.
      chatEnabled: !!this.config.get<string>('ANTHROPIC_API_KEY')?.trim(),
      // Whether the client registers the document and the spreadsheet widget. Off by default: clients before 0.7.4
      // can't open boards with widgets, so every client has to be updated first (see "Widgets" in the README).
      widgetsEnabled: /^(true|1|yes|on)$/i.test(
        this.config.get<string>('WIDGETS_ENABLED')?.trim() ?? '',
      ),
    };
  }
}
