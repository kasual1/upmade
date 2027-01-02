import { UpmadeTheme } from '../interfaces/theme.interface';
import type { UpmadeWidgetContext } from '../interfaces/widget-protocol.interface';
import { darkTheme } from '../themes/dark-theme';
import { lightTheme } from '../themes/light-theme';
import { UpmadeColorHelper } from './color.helper';

/** Where the values that widgets get come from. */
const WIDGET_TOKENS: Record<string, (theme: UpmadeTheme) => string | undefined> = {
  colorBackground: theme => theme.dialog?.backgroundColor,
  colorSurface: theme => theme.textInput?.suffixBackground,
  colorText: theme => theme.global?.textPrimary,
  colorTextMuted: theme => theme.textInput?.suffixColor,
  colorBorder: theme => theme.global?.borderColor,
  colorAccent: theme => theme.global?.primaryColor,
  colorAccentText: theme => theme.global?.primaryTextColor,
  colorDanger: theme => theme.notificationCard?.errorPillColor,
  fontFamily: theme => theme.global?.fontFamily,
  radius: theme => theme.object?.borderRadius,
};

export class ThemeHelper {
  private static readonly appliedVariableNames = new WeakMap<HTMLElement, Set<string>>();

  /**
   * Converts a camelCase string to kebab-case.
   * @example ThemeHelper.camelToKebab('controlHoverBackgroundColor') → 'control-hover-background-color'
   * @example ThemeHelper.camelToKebab('backgroundColor') → 'background-color'
   * @example ThemeHelper.camelToKebab('gap') → 'gap'
   */
  static camelToKebab(str: string): string {
    return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  }

  /**
   * Recursively flattens a theme object into a map of CSS variable names to values.
   * Skips the 'name' property at the root level since it's the theme identifier, not a CSS value.
   *
   * @param theme - The theme object to flatten
   * @param prefix - The CSS variable prefix (default: '--upmade')
   * @returns A Map of CSS variable names to their values
   *
   * @example
   * ThemeHelper.flattenThemeToVariables(lightTheme)
   * // Returns Map {
   * //   '--upmade-global-pointer-cursor' => 'pointer',
  * //   '--upmade-toolbar-gap' => '8px',
   * //   ...
   * // }
   */
  static flattenThemeToVariables(
    theme: UpmadeTheme,
    prefix = '--upmade',
  ): Map<string, string> {
    const variables = new Map<string, string>();

    const recurse = (obj: Record<string, unknown>, currentPrefix: string, isRoot = false): void => {
      for (const [key, value] of Object.entries(obj)) {
        // Skip the 'name' property at the root level
        if (isRoot && key === 'name') {
          continue;
        }

        const kebabKey = ThemeHelper.camelToKebab(key);
        const variableName = `${currentPrefix}-${kebabKey}`;

        if (typeof value === 'object' && value !== null) {
          recurse(value as Record<string, unknown>, variableName);
        } else if (typeof value === 'string') {
          variables.set(variableName, value);
        }
      }
    };

    recurse(theme as unknown as Record<string, unknown>, prefix, true);

    return variables;
  }

  /**
   * The part of a theme that widgets know. What a theme doesn't define comes from the built-in light or dark theme,
   * whichever is closer to its background.
   */
  static toWidgetTheme(theme: UpmadeTheme): UpmadeWidgetContext['theme'] {
    const background = theme.dialog?.backgroundColor;
    const isDark = background ? UpmadeColorHelper.getContrastColor(background) === '#ffffff' : theme.name === 'dark';
    const fallback = isDark ? darkTheme : lightTheme;
    const tokens = Object.entries(WIDGET_TOKENS).map(([name, read]) => [name, read(theme) ?? read(fallback) ?? '']);
    return { name: theme.name, isDark, tokens: Object.fromEntries(tokens) };
  }

  /**
   * Applies a map of CSS variables to an HTML element.
   *
   * @param element - The target HTML element
   * @param variables - A Map of CSS variable names to values
   */
  static applyVariablesToElement(
    element: HTMLElement,
    variables: Map<string, string>,
  ): void {
    for (const [name, value] of variables) {
      element.style.setProperty(name, value);
    }
  }

  /**
   * Convenience method that flattens a theme and applies it to an element in one call.
   *
   * @param element - The target HTML element
   * @param theme - The theme object to apply
   */
  static applyThemeToElement(element: HTMLElement, theme: UpmadeTheme): void {
    const variables = ThemeHelper.flattenThemeToVariables(theme);
    const previousVariableNames = ThemeHelper.appliedVariableNames.get(element);

    for (const name of previousVariableNames ?? []) {
      if (!variables.has(name)) {
        element.style.removeProperty(name);
      }
    }

    ThemeHelper.applyVariablesToElement(element, variables);
    ThemeHelper.appliedVariableNames.set(element, new Set(variables.keys()));
  }
}
