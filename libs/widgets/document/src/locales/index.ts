import { de } from './de';
import { en, type Texts } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import { nl } from './nl';
import { pl } from './pl';
import { pt } from './pt';

export type { Texts };

export const LOCALES: { readonly [language: string]: Texts } = { en, de, es, fr, it, nl, pl, pt };

/** The texts for a locale such as `de-AT`. English if the language isn't there. */
export function findTexts(locale: string): Texts {
  const language = locale.toLowerCase().split('-')[0];
  return Object.hasOwn(LOCALES, language) ? LOCALES[language] : en;
}

/** Puts values into the `{placeholders}` of a text. */
export function fillIn(text: string, values: { readonly [name: string]: string | number }): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder));
}
