import { ThemeHelper } from './theme.helper';
import { UpmadeTheme } from '../interfaces/theme.interface';
import { lightTheme } from '../themes/light-theme';
import { darkTheme } from '../themes/dark-theme';

describe('ThemeHelper', () => {
  describe('toWidgetTheme', () => {
    it('has a value for every token in the built-in themes', () => {
      for (const theme of [lightTheme, darkTheme]) {
        const { name, isDark, tokens } = ThemeHelper.toWidgetTheme(theme);

        expect([name, isDark]).toEqual([theme.name, theme === darkTheme]);
        expect(Object.keys(tokens)).toHaveLength(10);
        expect(Object.values(tokens).filter(value => typeof value !== 'string' || value === '')).toEqual([]);
      }
    });

    it('completes a custom theme with the built-in one that fits its background', () => {
      const theme = ThemeHelper.toWidgetTheme({ name: 'ocean', dialog: { backgroundColor: '#001020' }, global: { primaryColor: '#00ffff' } } as UpmadeTheme);

      expect(theme).toMatchObject({ name: 'ocean', isDark: true, tokens: { colorBackground: '#001020', colorAccent: '#00ffff', colorText: darkTheme.global!.textPrimary } });
    });
  });

  describe('camelToKebab', () => {
    it('should return single lowercase words unchanged', () => {
      expect(ThemeHelper.camelToKebab('gap')).toBe('gap');
    });

    it('should convert simple camelCase to kebab-case', () => {
      expect(ThemeHelper.camelToKebab('backgroundColor')).toBe('background-color');
    });

    it('should convert multiple camelCase words', () => {
      expect(ThemeHelper.camelToKebab('controlHoverBackgroundColor')).toBe('control-hover-background-color');
    });

    it('should handle consecutive capitals correctly', () => {
      expect(ThemeHelper.camelToKebab('htmlElement')).toBe('html-element');
    });

    it('should handle numbers in the string', () => {
      expect(ThemeHelper.camelToKebab('padding8px')).toBe('padding8px');
      expect(ThemeHelper.camelToKebab('item2Color')).toBe('item2-color');
    });

    it('should handle strings starting with lowercase', () => {
      expect(ThemeHelper.camelToKebab('borderRadius')).toBe('border-radius');
    });

    it('should handle already kebab-case strings', () => {
      expect(ThemeHelper.camelToKebab('border-radius')).toBe('border-radius');
    });

    it('should handle empty string', () => {
      expect(ThemeHelper.camelToKebab('')).toBe('');
    });
  });

  describe('flattenThemeToVariables', () => {
    it('should skip the name property at root level', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      const hasNameVariable = Array.from(variables.keys()).some((key) => key.includes('--upmade-name'));
      expect(hasNameVariable).toBe(false);
    });

    it('should create variables with --upmade prefix', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      for (const key of variables.keys()) {
        expect(key.startsWith('--upmade-')).toBe(true);
      }
    });

    it('should correctly flatten global variables', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.get('--upmade-global-focus-ring-color')).toBe('#333333');
      expect(variables.get('--upmade-global-focus-color')).toBe('#333333');
      expect(variables.get('--upmade-global-icon-color')).toBe('currentColor');
      expect(variables.get('--upmade-global-divider-color')).toBe('#e0e0e0');
      expect(variables.get('--upmade-selection-border-color')).toBe('#FF6AB5');
    });

    it('should correctly flatten engine variables', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.get('--upmade-engine-background-color')).toBe('#ffffff');
    });

    it('should flatten snap indicator styling variables for custom themes', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.get('--upmade-snap-indicator-fill')).toBe('rgba(255, 106, 181, 0.3)');
      expect(variables.get('--upmade-snap-indicator-fill-inactive')).toBe('rgba(255, 106, 181, 0.18)');
      expect(variables.get('--upmade-snap-indicator-stroke')).toBe('#FF6AB5');
      expect(variables.get('--upmade-snap-indicator-stroke-inactive')).toBe('rgba(255, 106, 181, 0.5)');
    });

    it('should correctly flatten toolbar variables', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.get('--upmade-toolbar-background-color')).toBe('#ffffff');
      expect(variables.get('--upmade-toolbar-border')).toBe('1px solid #ebebeb');
      expect(variables.get('--upmade-toolbar-control-hover-background-color')).toBe('hsl(0, 0%, 0%, 4.3%)');
      expect(variables.get('--upmade-toolbar-control-selected-background-color')).toBe('#0a0a0a');
    });

    it('should correctly flatten tooltip variables', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.get('--upmade-tooltip-background-color')).toBe('#ffffff');
      expect(variables.get('--upmade-tooltip-color')).toBe('#000000');
    });

    it('should correctly flatten menu variables', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.get('--upmade-menu-item-selected-background-color')).toBe('#0a0a0a');
      expect(variables.get('--upmade-menu-item-color')).toBe('#333333');
      expect(variables.get('--upmade-menu-background-color')).toBe('#ffffff');
    });

    it('should correctly flatten dropdown variables', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.get('--upmade-dropdown-text-color')).toBe('#333333');
      expect(variables.get('--upmade-dropdown-hover-background-color')).toBe('#f0f0f0');
      expect(variables.get('--upmade-dropdown-selected-background-color')).toBe('rgba(0, 0, 0, 0.06)');
    });

    it('should use custom prefix when provided', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme, '--custom');
      expect(variables.get('--custom-global-focus-color')).toBe('#333333');
      expect(variables.get('--custom-toolbar-background-color')).toBe('#ffffff');
    });

    it('should return the expected number of variables', () => {
      const variables = ThemeHelper.flattenThemeToVariables(lightTheme);
      expect(variables.size).toBe(387);
      expect(variables.get('--upmade-watermark-logo-color')).toBe(lightTheme.watermark!.logoColor);
      expect(variables.get('--upmade-chat-box-chip-background-color')).toBe(lightTheme.chatBox!.chipBackgroundColor);
      expect(variables.get('--upmade-object-box-shadow')).toBe(lightTheme.object!.boxShadow);
      expect(variables.get('--upmade-image-drop-shadow')).toBe(lightTheme.image!.dropShadow);
      expect(variables.get('--upmade-object-appear-animation-duration')).toBe(lightTheme.objectAppear!.animationDuration);
      expect(variables.get('--upmade-chat-box-chip-muted-text-color')).toBe('#71717a');
    });

    it('gives images no shadow in the default themes', () => {
      for (const theme of [lightTheme, darkTheme]) {
        expect(ThemeHelper.flattenThemeToVariables(theme).get('--upmade-image-drop-shadow')).toBe('none');
      }
    });
  });

  describe('applyVariablesToElement', () => {
    let mockElement: HTMLElement;
    let setPropertyMock: jest.Mock;

    beforeEach(() => {
      setPropertyMock = jest.fn();
      mockElement = {
        style: {
          setProperty: setPropertyMock,
        },
      } as unknown as HTMLElement;
    });

    it('should call setProperty for each variable', () => {
      const variables = new Map<string, string>([
        ['--upmade-global-focus-color', '#007acc'],
        ['--upmade-toolbar-gap', '8px'],
      ]);

      ThemeHelper.applyVariablesToElement(mockElement, variables);

      expect(setPropertyMock).toHaveBeenCalledTimes(2);
      expect(setPropertyMock).toHaveBeenCalledWith('--upmade-global-focus-color', '#007acc');
      expect(setPropertyMock).toHaveBeenCalledWith('--upmade-toolbar-gap', '8px');
    });

    it('should handle empty variables map', () => {
      const variables = new Map<string, string>();

      ThemeHelper.applyVariablesToElement(mockElement, variables);

      expect(setPropertyMock).not.toHaveBeenCalled();
    });
  });

  describe('applyThemeToElement', () => {
    let mockElement: HTMLElement;
    let setPropertyMock: jest.Mock;
    let removePropertyMock: jest.Mock;

    beforeEach(() => {
      setPropertyMock = jest.fn();
      removePropertyMock = jest.fn();
      mockElement = {
        style: {
          setProperty: setPropertyMock,
          removeProperty: removePropertyMock,
        },
      } as unknown as HTMLElement;
    });

    it('should apply all theme variables to the element', () => {
      ThemeHelper.applyThemeToElement(mockElement, lightTheme);

      expect(setPropertyMock).toHaveBeenCalledTimes(387);
    });

    it('should apply specific theme values correctly', () => {
      ThemeHelper.applyThemeToElement(mockElement, lightTheme);

      expect(setPropertyMock).toHaveBeenCalledWith('--upmade-global-focus-color', '#333333');
      expect(setPropertyMock).toHaveBeenCalledWith('--upmade-toolbar-background-color', '#ffffff');
      expect(setPropertyMock).toHaveBeenCalledWith('--upmade-tooltip-background-color', '#ffffff');
    });

    it('should work with custom theme objects', () => {
      const customTheme: UpmadeTheme = {
        ...lightTheme,
        global: {
          ...lightTheme.global,
          focusColor: '#ff0000',
        },
      };

      ThemeHelper.applyThemeToElement(mockElement, customTheme);

      expect(setPropertyMock).toHaveBeenCalledWith('--upmade-global-focus-color', '#ff0000');
    });

    it('should remove variables that are absent from the next theme', () => {
      const completeTheme = {
        name: 'complete',
        global: {
          focusColor: '#ffffff',
          dividerColor: '#333333',
        },
      } as UpmadeTheme;
      const partialTheme = {
        name: 'partial',
        global: {
          focusColor: '#000000',
        },
      } as UpmadeTheme;

      ThemeHelper.applyThemeToElement(mockElement, completeTheme);
      ThemeHelper.applyThemeToElement(mockElement, partialTheme);

      expect(removePropertyMock).toHaveBeenCalledWith('--upmade-global-divider-color');
      expect(removePropertyMock).not.toHaveBeenCalledWith('--upmade-global-focus-color');
      expect(setPropertyMock).toHaveBeenLastCalledWith('--upmade-global-focus-color', '#000000');
    });
  });
});
