import { UpmadeTermVars } from '../interfaces/localization.interface';
import type { UpmadeLocalizedText } from '../interfaces/widget.interface';

/**
 * Pure static utilities for localization term resolution.
 */
export class LocalizationHelper {
  /**
   * Interpolates `{placeholder}` tokens in a term template with the provided
   * variables. Tokens without a matching variable are left untouched.
   *
   * @param template - The raw term string, e.g. `'Expires {date}'`
   * @param vars - Map of placeholder names to replacement values
   * @returns The interpolated string
   *
   * @example
   * LocalizationHelper.interpolate('Hello {name}', { name: 'Ada' }); // 'Hello Ada'
   */
  static interpolate(template: string, vars?: UpmadeTermVars): string {
    if (!vars) {
      return template;
    }
    return template.replace(/\{(\w+)\}/g, (match, key: string) => {
      const value = vars[key];
      return value === undefined || value === null ? match : String(value);
    });
  }

  /**
   * The text for a locale: its own, that of its language, or the English one.
   *
   * @example
   * LocalizationHelper.resolveText({ en: 'List', de: 'Liste' }, 'de-AT'); // 'Liste'
   */
  static resolveText(text: UpmadeLocalizedText, locale: string): string {
    if (typeof text === 'string') {
      return text;
    }
    const match = [locale, locale.split('-')[0], 'en'].find(code => Object.hasOwn(text, code)) ?? 'en';
    return text[match];
  }
}
