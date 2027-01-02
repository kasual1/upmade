# Theme Pattern

## Location

- CSS variables used in: the `.css`, `.tsx` and `.ts` files of `libs/core/src`, `libs/engine/core/src` and `libs/editor/core/src`
- Theme interface: `interfaces/theme.interface.ts` (the generator adds missing keys, comments are written by hand)
- Theme presets: `themes/light-theme.ts`, `themes/dark-theme.ts`
- Theme helper: `helpers/theme.helper.ts`
- Theme manager: `classes/managers/theme.manager.ts`
- Generator script: `scripts/generate-theme-interface.js`

## Adding a New CSS Variable

### Step 1: Use the variable in CSS or TSX

In a `.css` file:
```css
.my-element {
  color: var(--upmade-my-component-text-color, #333333);
}
```

Or in a `.tsx` file (inline style):
```tsx
style={{ color: 'var(--upmade-my-component-text-color, #333333)' }}
```

### Step 2: Run the generator

```bash
node scripts/generate-theme-interface.js
```

This finds all complete `--upmade-*` names in the sources (not in specs) and adds the missing ones to `theme.interface.ts`, sorted into their category. What the interface has already stays as it is, with its comments. The output lists:

- **Added**: check that the names and categories are what you meant
- **In the theme, but not read by any source**: reported only, because removing a key breaks the themes of apps that set it. Names that are put together at runtime show up here too
- **Not part of the theme**: variables without a known category, and those in `INTERNAL_VARIABLES`

Add a comment to a new key where its name doesn't say enough, for example which length it is.

### Step 3: Add values to theme presets

In `themes/light-theme.ts`:
```typescript
myComponent: {
  textColor: '#333333',
},
```

In `themes/dark-theme.ts`:
```typescript
myComponent: {
  textColor: '#e0e0e0',
},
```

### Step 4: Update related unit tests

If any tests assert generated theme metadata or flattened variable totals (for example in `helpers/theme.helper.spec.ts`), update those expectations to reflect the new CSS variables.

Then run repository tests from root:

```bash
npm run test
```

## Naming Convention

```
--upmade-<category>-<property-name>
```

- Category = component or domain (e.g., `toolbar`, `menu`, `selection-box`)
- Property = camelCase when in TypeScript, kebab-case in CSS

Examples:
- `--upmade-toolbar-background-color` → `toolbar.backgroundColor`
- `--upmade-selection-box-border-color` → `selection.boxBorderColor`

## Category Detection

The generator groups variables by matching known category prefixes (longest match first). To add a new top-level category, such as `widget-menu` (`widgetMenu` in the theme), add it to the `KNOWN_CATEGORIES` array in `scripts/generate-theme-interface.js`. Variables that only a component sets for itself belong in `INTERNAL_VARIABLES`.

## How Themes Are Applied

1. `UpmadeThemeManager` holds a registry of `UpmadeTheme` objects
2. `ThemeHelper.flattenThemeToVariables(theme)` converts the nested theme object to a flat `Record<string, string>` of CSS variable names → values
3. `ThemeHelper.applyVariablesToElement(vars, element)` writes them as inline styles on the host element
4. Components read variables via `var(--upmade-*, fallback)` in their CSS

## What Widgets and Iframes Get

Themes don't reach into an iframe. Widgets get a small set of tokens instead, made by `ThemeHelper.toWidgetTheme(theme)`. See "Adding a Theme Token" in [widgets.md](widgets.md).

## ThemeAwareColor

For object properties that change with theme (e.g., object fill/border):

```typescript
import { ThemeAwareColor } from '../../constants/color-palette.constants';

const color: ThemeAwareColor = {
  light: 'var(--upmade-my-var)',
  dark: 'var(--upmade-my-var)',
};
```

Resolved at render time via `UpmadeColorHelper.resolveThemeColor(color, currentTheme)`.

## Rules

- Always provide a fallback in `var()` declarations
- Prefix ALL custom properties with `--upmade-`
- Never hardcode colors in components — always use CSS variables
- Keep light and dark theme presets in sync (same keys)
- When switching themes, remove variables applied by the previous theme that are absent from the next theme; partial custom themes must not inherit stale values
- Run the generator after adding variables. Remove the key by hand when you remove a variable, and mention it in the release notes
