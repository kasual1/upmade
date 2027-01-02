import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import type { UpmadeWidgetRegistration } from '@upmade/angular-editor';
import { ConfigService } from '../services/config.service';

/**
 * The widgets to register, none while they are turned off (see /api/config). Loaded before the editor is shown, so
 * that saved widgets don't appear as placeholders first. Never rejects: without widgets the app still works, but a
 * failing resolver would leave the page blank.
 */
export const widgetsResolver: ResolveFn<readonly UpmadeWidgetRegistration[]> = async () => {
  const configService = inject(ConfigService);
  if (!(await configService.areWidgetsEnabled())) {
    return [];
  }
  try {
    return (await import('../components/widgets')).WIDGETS;
  } catch (error) {
    console.error('The widgets could not be loaded.', error);
    return [];
  }
};
