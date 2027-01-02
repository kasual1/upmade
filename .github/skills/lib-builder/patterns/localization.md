# Localization Pattern

## Location

`libs/core/src/interfaces/localization.interface.ts`
`libs/core/src/classes/managers/localization.manager.ts`
`libs/core/src/locales/`
`libs/core/src/helpers/localization.helper.ts`
`libs/engine/core/src/components/upmade-engine/`
`libs/editor/core/src/components/`

## Purpose

Upmade localization is built around named term keys and a per-editor localization manager. Built-in locales define the strings in English, German, French, Portuguese, Spanish, Polish, Dutch and Italian (`en`, `de`, `fr`, `pt`, `es`, `pl`, `nl`, `it`); consumers can register custom locales or override subsets of terms.

## Core Model

| Piece | Responsibility |
|------|-----------------|
| `UpmadeTerms` | Compile-time contract for all known term keys |
| `UpmadeLocale` | One locale definition with `code`, optional `label`, and partial `terms` |
| `UpmadeLocalizationManager` | Locale registration, fallback resolution, interpolation, persistence |
| `upmade-engine` | Exposes localization APIs to the editor and wrapper consumers |
| `upmade-editor` | Resolves terms once and passes strings into UI components as props |

## Resolution Rules

The manager resolves terms in this order:

1. active locale's custom terms
2. active locale's built-in terms
3. fallback locale's custom terms
4. fallback locale's built-in terms
5. the key itself

After resolution, `{placeholder}` tokens are interpolated with the provided values.

## Public API Expectations

- `upmade-engine` exposes `t(key, vars?)` for resolving a single term
- `upmade-engine` may also expose a bulk helper such as `getResolvedTerms()` when a UI layer needs many strings at once
- UI components should receive resolved strings via `@Prop()` instead of reaching into `UpmadeCore`
- Core and editor components may use the localization manager directly when they own the orchestration

## Adding New UI Terms

1. Add the key to `UpmadeTerms` in `interfaces/localization.interface.ts`
2. Add the English fallback value in `locales/en-locale.ts`
3. Add matching translations to all other files in `locales/`. `localization.manager.spec.ts` fails if one lacks a key
4. Resolve the new key in `upmade-editor` so UI components receive the translated string through props
5. Prefer namespaced, dotted keys such as `settings.general.theme.label`
6. List the new keys on the localization terms page of the website docs, and in the release notes: apps with a locale of their own have to add them

## Texts That Aren't Terms

Titles and descriptions of a widget come with the widget, as `UpmadeLocalizedText`: a string, or one string per language. Resolve them with `LocalizationHelper.resolveText(text, locale)`, which falls back from `de-AT` to `de` to `en`. Labels that apps pass in, such as `label` of a toolbar item or titlebar button, go through `translate()`: a term key is translated, any other text is shown as it is.

## Component Wiring Rules

- Reusable UI components should be dumb: `@Prop() terms: Partial<Record<UpmadeTermKey, string>> = {}` is the preferred shape for translated labels
- Keep the English default inline at the usage site so the UI still renders if a term is missing
- If a component is actually core-orchestration code, it may call `this.core.localizationManager.translate(...)` directly
- Do not store translated labels only in module-level constants if they need to react to locale changes

## Tests

- Add or update localization manager tests when changing fallback logic, persistence, or locale registration
- Add component tests when a translated prop changes behavior or accessibility labels
- Include at least one late-prop update test when localization is bridged through long-lived collaborators