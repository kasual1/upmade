---
sidebar_label: Theming
title: "Theming | Upmade for React"
description: "Reference for the theme groups of the UpmadeTheme interface and their light and dark default values."
toc_max_heading_level: 2
---

# Theming

This is the API reference for the `UpmadeTheme`. It lists the theme groups and their light and dark default values. Override selected values by spreading an existing preset and replacing only the properties you want to customize.

```tsx
import { UpmadeEditor, lightTheme, type UpmadeTheme } from '@upmade/react-editor';

const customTheme: UpmadeTheme = {
	...lightTheme,
	name: 'branded-purple-flat',
	global: { ...lightTheme.global, primaryColor: '#7c3aed', textPrimary: '#3b2a66' },
	engine: { ...lightTheme.engine, backgroundColor: 'transparent' },
	toolbar: {
		...lightTheme.toolbar,
		backgroundColor: '#f8f2ff',
		borderRadius: '0px',
		controlSelectedBackgroundColor: '#7c3aed',
	},
};

export function BrandedEditor() {
	return <UpmadeEditor themes={[customTheme]} theme={customTheme.name} />;
}
```

## Global

| Property | Light default | Dark default |
|----------|---------------|--------------|
| agenticCursorFontFamily | (`global.fontFamily`) | (`global.fontFamily`) |
| agenticCursorLabelActionColor | #71717a | #a1a1aa |
| agenticCursorLabelActionHoverBackgroundColor | #f4f4f5 | #2a2a2f |
| agenticCursorLabelBackgroundColor | #ffffff | #1c1c1f |
| agenticCursorLabelBorderColor | #e4e4e7 | #2e2e33 |
| agenticCursorLabelBorderRadius | (unset: `999px`) | (unset: `999px`) |
| agenticCursorLabelBoxShadow | 0 1px 2px rgba(16, 16, 24, 0.05), 0 6px 16px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45) |
| agenticCursorLabelFontSize | (unset: `12px`) | (unset: `12px`) |
| agenticCursorLabelIconSize | (unset: `18px`) | (unset: `18px`) |
| agenticCursorLabelTextColor | #0a0a0a | #fafafa |
| agenticCursorRippleSize | (unset: `28px`) | (unset: `28px`) |
| agenticCursorSelectionBorderWidth | (unset: `1.5px`) | (unset: `1.5px`) |
| agenticCursorSelectionFillOpacity | (unset: `0`) | (unset: `0`) |
| agenticCursorStatusMaxWidth | (unset: `240px`) | (unset: `240px`) |
| borderColor | #ebebeb | #2e2e33 |
| dividerColor | #e0e0e0 | #2e2e33 |
| focusColor | #333333 | #FF6AB5 |
| focusRingColor | #333333 | #FF6AB5 |
| fontFamily | sans-serif | sans-serif |
| iconColor | currentColor | currentColor |
| scrollbarThumbColor | #ebebeb | #3a3a40 |
| textPrimary | #000000 | #fafafa |
| textSecondary | #333333 | #d4d4d8 |

Agents' cursors also read these CSS variables, which have no token, each also as `--upmade-global-agentic-cursor-*`: `--upmade-agentic-cursor-fade-delay` (`3.5s`), `--upmade-agentic-cursor-fade-duration` (`600ms`), `--upmade-agentic-cursor-faded-opacity` (`0.5`), `--upmade-agentic-cursor-idle-hide-delay` (`400ms`), `--upmade-agentic-cursor-label-dot-size` (`8px`), `--upmade-agentic-cursor-selection-label-offset` (`4px`), `--upmade-agentic-cursor-rotation-handle-border-width` (`2px`), and `--upmade-agentic-cursor-rotation-handle-fill` (`selection.handleColor`). An idle agent's cursor and caret fade after the fade delay, except the cursor of the agent selected above the chat box or of one with a status; `none` turns the fade off.

## Awareness

Applies to collaborators' cursors and their labels. The cursors of agents, collaborators' agents included, use the `agenticCursor*` tokens in [Global](#global).

| Property | Light default | Dark default |
|----------|---------------|--------------|
| cursorLabelActionColor | #71717a | #a1a1aa |
| cursorLabelActionHoverBackgroundColor | #f4f4f5 | #2a2a2f |
| cursorLabelBackgroundColor | #ffffff | #1c1c1f |
| cursorLabelBorderColor | #e4e4e7 | #2e2e33 |
| cursorLabelBorderRadius | (unset: `999px`) | (unset: `999px`) |
| cursorLabelBoxShadow | 0 1px 2px rgba(16, 16, 24, 0.05), 0 6px 16px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45) |
| cursorLabelFontSize | (unset: `12px`) | (unset: `12px`) |
| cursorLabelIconSize | (unset: `18px`) | (unset: `18px`) |
| cursorLabelTextColor | #0a0a0a | #fafafa |
| cursorTransitionDuration | (unset: `100ms`) | (unset: `100ms`) |
| fontFamily | (`global.fontFamily`) | (`global.fontFamily`) |

## Back To Content

| Property | Light default | Dark default |
|----------|---------------|--------------|
| activeBackgroundColor | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 8px 24px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45) |
| color | #000000 | #fafafa |
| hoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |

## Checkerboard

| Property | Light default | Dark default |
|----------|---------------|--------------|
| colorDark | #cccccc | #2a2a2f |
| colorLight | #ffffff | #3a3a40 |

## Color Palette

| Property | Light default | Dark default |
|----------|---------------|--------------|
| circleBorderColor | #dddcdc | #3f3f46 |
| hoverBackgroundColor | #ebebeb | #2a2a2f |
| selectedBackgroundColor | #ebebeb | #2a2a2f |

## Context Menu

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.05), 0 6px 16px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45) |
| dividerColor | rgba(0, 0, 0, 0.1) | rgba(255, 255, 255, 0.08) |
| itemActiveBackgroundColor | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| itemColor | #333333 | #e4e4e7 |
| itemDisabledColor | #aaaaaa | #5c5c63 |
| itemHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |

## Current User Dialog

| Property | Light default | Dark default |
|----------|---------------|--------------|
| emailColor | #666666 | #a1a1aa |
| nameColor | #333333 | #fafafa |

## Dialog

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backdropColor | rgba(0, 0, 0, 0.4) | rgba(0, 0, 0, 0.6) |
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 14px 36px rgba(16, 16, 24, 0.12) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 14px 36px rgba(0, 0, 0, 0.55) |
| closeButtonActiveBackground | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| closeButtonBackground | transparent | transparent |
| closeButtonColor | #333333 | #d4d4d8 |
| closeButtonHoverBackground | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| closeButtonHoverColor | #000000 | #fafafa |
| fontFamily | inherit | - |
| footerBorder | 1px solid #ebebeb | 1px solid #2e2e33 |
| headerBorder | 1px solid #ebebeb | 1px solid #2e2e33 |
| titleColor | #000000 | #fafafa |

## Dynamic Object

Overrides the [Object](#object) corner radius and shadow for dynamic objects, as the CSS variables `--upmade-dynamic-object-border-radius` and `--upmade-dynamic-object-box-shadow`. Unset by default, so dynamic objects use `object.borderRadius` and `object.boxShadow`. A dynamic object's own `borderRadius` and `boxShadow` override both.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| borderRadius | (`object.borderRadius`) | (`object.borderRadius`) |
| boxShadow | (`object.boxShadow`) | (`object.boxShadow`) |

## Dropdown

| Property | Light default | Dark default |
|----------|---------------|--------------|
| accentColor | #0a0a0a | #FF6AB5 |
| background | #ffffff | #141416 |
| borderColor | #dbdbdb | #34343a |
| borderRadius | 6px | 6px |
| hoverBackgroundColor | #f0f0f0 | #2a2a2f |
| hoverBorderColor | #cccccc | #45454c |
| menuBorderRadius | 6px | 6px |
| selectedBackgroundColor | rgba(0, 0, 0, 0.06) | rgba(255, 106, 181, 0.14) |
| textColor | #333333 | #e4e4e7 |

## Editor

| Property | Light default | Dark default |
|----------|---------------|--------------|
| notificationAnimationDuration | (unset: `220ms`) | (unset: `220ms`) |
| notificationAnimationEasing | (unset: `cubic-bezier(0.22, 1, 0.36, 1)`) | (unset: `cubic-bezier(0.22, 1, 0.36, 1)`) |
| notificationDismissAnimationDuration | (unset: `180ms`) | (unset: `180ms`) |
| notificationDismissAnimationEasing | (unset: `ease-in`) | (unset: `ease-in`) |
| toolbarBottom | (unset: `14px`) | (unset: `14px`) |
| toolbarTransform | (unset: `translateY(300%)`) | (unset: `translateY(300%)`) |
| toolbarTransition | (unset: `ease-in-out`) | (unset: `ease-in-out`) |
| toolbarTransitionDuration | (unset: `0.1s`) | (unset: `0.1s`) |
| topCenterNotificationTop | (unset: `14px`) | (unset: `14px`) |
| topCenterNotificationZIndex | (unset: `10001`) | (unset: `10001`) |
| topLeftButtonsLeft | (unset: `14px`) | (unset: `14px`) |
| topLeftButtonsTop | (unset: `14px`) | (unset: `14px`) |
| topRightButtonsRight | (unset: `14px`) | (unset: `14px`) |
| topRightButtonsTop | (unset: `14px`) | (unset: `14px`) |

## Element Highlight

Applies to the highlights and the picking highlight drawn inside the pages of iframe objects, see [Interacting with iFrame Content](../advanced/dynamic-objects.md#interacting-with-iframe-content). The values are applied as the CSS variables `--upmade-element-highlight-color`, `--upmade-element-highlight-background-color`, and `--upmade-element-highlight-label-text-color`. A custom highlight or picking `color` is filled with a light tint of that color instead of `backgroundColor`.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | rgba(255, 106, 181, 0.12) | rgba(255, 106, 181, 0.14) |
| color | #FF6AB5 | #FF6AB5 |
| labelTextColor | #ffffff | #ffffff |

## Engine

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #121214 |

## Font Size

| Property | Light default | Dark default |
|----------|---------------|--------------|
| hoverBackgroundColor | #ebebeb | #2a2a2f |
| selectedBackgroundColor | #ebebeb | #2a2a2f |
| textColor | #333333 | #e4e4e7 |

## Iframe

Overrides the [Object](#object) corner radius and shadow for iframe objects, as the CSS variables `--upmade-iframe-border-radius` and `--upmade-iframe-box-shadow`. Unset by default, so iframes use `object.borderRadius` and `object.boxShadow`. An iframe's own `borderRadius` and `boxShadow` override both.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| borderRadius | (`object.borderRadius`) | (`object.borderRadius`) |
| boxShadow | (`object.boxShadow`) | (`object.boxShadow`) |

## Image

The corner radius and shadow of images, as the CSS variables `--upmade-image-border-radius` and `--upmade-image-drop-shadow`. Images are not cards, so they do not use the [Object](#object) defaults: by default they have square corners and no shadow. A shadow is a CSS `filter` made of `drop-shadow()` functions rather than a `box-shadow`, so it follows the visible shape of transparent images such as SVGs and icons, rounded corners included, for example `drop-shadow(0 1px 2px rgba(16, 16, 24, 0.04)) drop-shadow(0 14px 36px rgba(16, 16, 24, 0.12))`. Filters are costly to draw, so expect canvases with many images to pan and zoom less smoothly with one. An image shown larger than the size it was added at keeps the shadow of that size, so zooming in does not make it more expensive. An image's own `borderRadius` and `dropShadow` override both (`'none'` removes the shadow from that image).

| Property | Light default | Dark default |
|----------|---------------|--------------|
| borderRadius | (unset: `0`) | (unset: `0`) |
| dropShadow | none | none |

## Line Endings

| Property | Light default | Dark default |
|----------|---------------|--------------|
| hoverBackgroundColor | #ebebeb | #2a2a2f |
| labelColor | #666666 | #a1a1aa |
| optionBackground | #ffffff | #1c1c1f |
| selectedBackgroundColor | #ebebeb | #2a2a2f |

## Loading Placeholder

Applies to the placeholder the engine draws over an object while its [`isLoading`](./objects.md#loading-state) is `true`: a grey surface with rounded corners and a glare that sweeps across it. It also shows where a generated UI will appear while the model writes it, when its tool call streams in. The values are applied as the CSS variables `--upmade-loading-placeholder-background-color`, `--upmade-loading-placeholder-border-radius`, `--upmade-loading-placeholder-glare-color`, `--upmade-loading-placeholder-box-shadow`, and `--upmade-loading-placeholder-animation-duration`. `borderRadius` and `boxShadow` are unset by default, so the placeholder takes the corner radius of the object it covers and `object.boxShadow` (no shadow over images, which have none by default), and content keeps its corners and shadow when it replaces the placeholder. The glare stops when the user prefers reduced motion.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| animationDuration | 1.6s | 1.6s |
| backgroundColor | #e5e7eb | #232327 |
| borderRadius | (the object's radius) | (the object's radius) |
| boxShadow | (`object.boxShadow`) | (`object.boxShadow`) |
| glareColor | rgba(255, 255, 255, 0.6) | rgba(255, 255, 255, 0.06) |

## Login Dialog

| Property | Light default | Dark default |
|----------|---------------|--------------|
| buttonActiveBackground | #ebebeb | #2e2e33 |
| buttonBackground | #ffffff | #1c1c1f |
| buttonBorderColor | #e0e0e0 | #34343a |
| buttonHoverBackground | #f5f5f5 | #232327 |
| buttonHoverBorderColor | #cccccc | #45454c |
| buttonTextColor | #333333 | #e4e4e7 |
| spinnerActiveColor | #333333 | #FF6AB5 |
| spinnerColor | #cccccc | #3f3f46 |
| subtitleColor | #666666 | #a1a1aa |

## Master Detail

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backButtonColor | #333333 | #d4d4d8 |
| backgroundColor | #ffffff | #1c1c1f |
| detailBackgroundColor | #ffffff | #1c1c1f |
| detailFocusOutline | 2px solid #333333 | 2px solid #FF6AB5 |
| menuBackgroundColor | #ffffff | #1c1c1f |
| menuBorderRight | 1px solid #ebebeb | 1px solid #2e2e33 |
| menuItemActiveBackgroundColor | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| menuItemBackgroundColor | transparent | transparent |
| menuItemChevronColor | #aaaaaa | #71717a |
| menuItemColor | #333333 | #e4e4e7 |
| menuItemDisabledColor | #aaaaaa | #5c5c63 |
| menuItemFocusOutline | 2px solid #333333 | 2px solid #FF6AB5 |
| menuItemHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| menuItemSelectedBackgroundColor | #0a0a0a | #FF6AB5 |
| menuItemSelectedColor | #ffffff | #ffffff |
| menuItemSelectedHoverBackgroundColor | #0a0a0a | #FF6AB5 |

## Menu

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 8px 24px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45) |
| itemButtonHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| itemChildOpenBackgroundColor | hsl(0, 0%, 0%, 3%) | hsl(0, 0%, 100%, 4%) |
| itemColor | #333333 | #e4e4e7 |
| itemEditingBackgroundColor | #f0f0f0 | #2a2a2f |
| itemInputBorder | 1px solid #333333 | 1px solid #FF6AB5 |
| itemInputBorderColorOnSelected | #ffffff | #ffffff |
| itemInputCaretColor | #333333 | #e4e4e7 |
| itemInputCaretColorOnSelected | #ffffff | #ffffff |
| itemInputSelectionColor | #FF6AB5 | #FF6AB5 |
| itemInputSelectionColorOnSelected | rgba(255, 255, 255, 0.55) | rgba(255, 255, 255, 0.45) |
| itemInputSelectionTextColor | #ffffff | #ffffff |
| itemInputSelectionTextColorOnSelected | #ffffff | #ffffff |
| itemOverlayBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| itemSelectedBackgroundColor | #0a0a0a | #FF6AB5 |
| itemSelectedColor | #ffffff | #ffffff |

## More Menu

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| borderRadius | 12px | 12px |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 8px 24px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45) |
| buttonActiveBackgroundColor | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| buttonColor | #000000 | #fafafa |
| buttonHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| innerBorderRadius | 12px | 12px |

## Notification Card

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #e5e7eb | 1px solid #2e2e33 |
| borderRadius | 12px | 12px |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.05), 0 6px 16px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45) |
| color | #111827 | #e4e4e7 |
| dismissButtonActiveBackgroundColor | #e5e7eb | hsl(0, 0%, 100%, 10%) |
| dismissButtonBackgroundColor | transparent | transparent |
| dismissButtonBorderRadius | 6px | 6px |
| dismissButtonColor | #4b5563 | #a1a1aa |
| dismissButtonHoverBackgroundColor | #f3f4f6 | hsl(0, 0%, 100%, 6%) |
| dismissButtonSize | 24px | 24px |
| errorPillBackgroundColor | #fef2f2 | rgba(239, 68, 68, 0.16) |
| errorPillColor | #b91c1c | #fca5a5 |
| headerGap | 8px | 8px |
| headerMarginBottom | 8px | 8px |
| headerRightGap | 6px | 6px |
| infoPillBackgroundColor | #eff6ff | rgba(255, 106, 181, 0.16) |
| infoPillColor | #1d4ed8 | #ff9fcf |
| maxWidth | 360px | 360px |
| messageColor | inherit | inherit |
| messageFontSize | 14px | 14px |
| messageLineHeight | 1.45 | 1.45 |
| padding | 12px 14px | 12px 14px |
| pillBackgroundColor | #eff6ff | rgba(255, 106, 181, 0.16) |
| pillBorderRadius | 999px | 999px |
| pillColor | #1d4ed8 | #ff9fcf |
| pillFontSize | 12px | 12px |
| pillFontWeight | 600 | 600 |
| pillHeight | 22px | 22px |
| pillPadding | 0 8px | 0 8px |
| timestampColor | #6b7280 | #71717a |
| timestampFontSize | 12px | 12px |
| warningPillBackgroundColor | #fff7ed | rgba(245, 158, 11, 0.16) |
| warningPillColor | #b45309 | #fcd34d |

## Numeric Input

| Property | Light default | Dark default |
|----------|---------------|--------------|
| borderColor | #dbdbdb | #34343a |
| borderRadius | 6px | 6px |
| focusBorderColor | #333333 | #FF6AB5 |
| hoverBorderColor | #cccccc | #45454c |
| inputBackground | #ffffff | #141416 |
| labelColor | #666666 | #a1a1aa |
| selectionBackground | #FF6AB5 | #FF6AB5 |
| selectionColor | #ffffff | #ffffff |
| spinnerActiveBackground | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| spinnerBackground | transparent | transparent |
| spinnerBorderRadius | 5px | 5px |
| spinnerColor | #333333 | #d4d4d8 |
| spinnerHoverBackground | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| textColor | #333333 | #e4e4e7 |

## Object

The default corner radius and shadow of the canvas objects that are cards: [iframes](#iframe) and [dynamic objects](#dynamic-object). They are applied as the CSS variables `--upmade-object-border-radius` and `--upmade-object-box-shadow`; set the shadow to `none` to remove it. `iframe` and `dynamicObject` override them for one kind of object, and an object's own `borderRadius` and `boxShadow` override both (`'none'` removes the shadow for that object). Images have their own shadow, off by default, see [Image](#image).

An iframe's document is always clipped to its rounded corners. A dynamic object clips its content to them too, unless its `clipContent` is `false`. Inside a card object, `var(--upmade-content-border-radius)` holds its resolved radius, so content can round its own corners to match.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| borderRadius | 12px | 12px |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 14px 36px rgba(16, 16, 24, 0.12) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 14px 36px rgba(0, 0, 0, 0.5) |

## Object Appear

The appear animation of objects that come onto the canvas from app code or agents: objects added with the editor's `addObject()` and `addObjects()`, objects agents place with `agent.addObject()` (also with `instant`), and images picked with the image tool. They fade in while they rise into place. Objects added with one `addObjects()` call appear one after another, `stagger` apart; the tenth and later objects appear together with the ninth, and calls with more than 50 objects don't animate. Picked images appear together, with their selection. Objects the user draws, pastes or duplicates, the shapes, lines and texts agents draw, objects of collaborators, and loaded or restored documents don't appear.

The animation is purely visual: the object is at its place, with its opacity, from the start, and nothing is written to the document. An iframe appears once its document has loaded, or at once while it shows its loading placeholder, and a group once its children can. Titlebars appear with their objects and stay hidden while their object waits. Screenshots and exports show objects in place. The tokens are applied as the CSS variables `--upmade-object-appear-animation-duration`, `--upmade-object-appear-animation-easing`, `--upmade-object-appear-distance` (in canvas units) and `--upmade-object-appear-stagger`. Set `animationDuration` to `0s` to turn the animation off. Give `animationDuration` and `stagger` as plain times (`600ms`, `0.6s`), not with `calc()` or `var()`. It is also off while the user prefers reduced motion.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| animationDuration | 600ms | 600ms |
| animationEasing | cubic-bezier(0.33, 1, 0.68, 1) | cubic-bezier(0.33, 1, 0.68, 1) |
| distance | 14px | 14px |
| stagger | 110ms | 110ms |

## Opacity Slider

| Property | Light default | Dark default |
|----------|---------------|--------------|
| activeColor | #0a0a0a | #FF6AB5 |
| thumbBorderColor | #0a0a0a | #FF6AB5 |
| thumbColor | #ffffff | #ffffff |
| trackColor | #e0e0e0 | #34343a |

## Pill Tabs

| Property | Light default | Dark default |
|----------|---------------|--------------|
| background | #f0f0f0 | #141416 |
| tabBackground | transparent | transparent |
| tabBackgroundHover | rgba(0, 0, 0, 0.05) | rgba(255, 255, 255, 0.05) |
| tabBackgroundSelected | #ffffff | #2a2a2f |
| tabLabelMaxWidth | 10rem | 10rem |
| tabShadowSelected | 0 1px 2px rgba(16, 16, 24, 0.08), 0 2px 6px rgba(16, 16, 24, 0.06) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 2px 6px rgba(0, 0, 0, 0.3) |
| tabTextColor | #666666 | #a1a1aa |
| tabTextColorSelected | #000000 | #fafafa |


## Selection

| Property | Light default | Dark default |
|----------|---------------|--------------|
| borderColor | #FF6AB5 | #FF6AB5 |
| boxBackgroundColor | rgba(255, 106, 181, 0.2) | rgba(255, 106, 181, 0.16) |
| boxBorderColor | rgba(255, 106, 181, 0.5) | rgba(255, 106, 181, 0.5) |
| handleColor | #ffffff | #1c1c1f |
| handleStrokeColor | #FF6AB5 | #FF6AB5 |

## Settings

| Property | Light default | Dark default |
|----------|---------------|--------------|
| contentHeadingColor | #000000 | #fafafa |
| contentTextColor | #333333 | #d4d4d8 |
| descriptionColor | #666666 | #a1a1aa |
| labelColor | #333333 | #e4e4e7 |
| shortcutItemBg | #f8f8f8 | #232327 |
| shortcutKeyBg | #ffffff | #1c1c1f |
| shortcutKeyBorder | #e0e0e0 | #34343a |
| shortcutKeyColor | #555555 | #d4d4d8 |

## Shape Fill

| Property | Light default | Dark default |
|----------|---------------|--------------|
| hoverBackgroundColor | #ebebeb | #2a2a2f |
| optionBackground | #ffffff | #1c1c1f |
| selectedBackgroundColor | #ebebeb | #2a2a2f |

## Share Dialog

| Property | Light default | Dark default |
|----------|---------------|--------------|
| borderColor | #e5e5e5 | #2e2e33 |
| copyButtonBackground | #ffffff | #1c1c1f |
| copyButtonColor | #666666 | #d4d4d8 |
| copyButtonHoverBackground | #e8e8e8 | #2a2a2f |
| copyButtonHoverColor | #333333 | #fafafa |
| copySuccessBackground | #d4edda | rgba(34, 197, 94, 0.18) |
| copySuccessColor | #28a745 | #86efac |
| descriptionColor | #666666 | #a1a1aa |
| inputBackground | #f5f5f5 | #141416 |
| inputBorderColor | #e0e0e0 | #34343a |
| inputTextColor | #333333 | #e4e4e7 |
| labelColor | #333333 | #e4e4e7 |
| revokeButtonBorderColor | #dc3545 | #f87171 |
| revokeButtonColor | #dc3545 | #f87171 |
| revokeButtonHoverBackground | #dc3545 | #ef4444 |
| revokeButtonHoverColor | #ffffff | #ffffff |
| selectionColor | #ffd6eb | rgba(255, 106, 181, 0.4) |

## Slide Toggle

| Property | Light default | Dark default |
|----------|---------------|--------------|
| thumbColor | #fff | #ffffff |
| thumbSize | 18px | 18px |
| trackCheckedColor | #0a0a0a | #FF6AB5 |
| trackColor | #ccc | #3f3f46 |
| transitionDuration | - | 0.2s |

## Snap

| Property | Light default | Dark default |
|----------|---------------|--------------|
| indicatorFill | rgba(255, 106, 181, 0.3) | rgba(255, 106, 181, 0.3) |
| indicatorFillInactive | rgba(255, 106, 181, 0.18) | rgba(255, 106, 181, 0.18) |
| indicatorStroke | #FF6AB5 | #FF6AB5 |
| indicatorStrokeInactive | rgba(255, 106, 181, 0.5) | rgba(255, 106, 181, 0.5) |
| lineStroke | rgba(0, 0, 0, 0.2) | rgba(255, 255, 255, 0.25) |

## Split Button

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 8px 24px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45) |
| color | #000000 | #fafafa |
| dividerBackgroundColor | #ebebeb | #2e2e33 |
| hoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |

## Stroke Size

| Property | Light default | Dark default |
|----------|---------------|--------------|
| hoverBackgroundColor | #ebebeb | #2a2a2f |
| selectedBackgroundColor | #ebebeb | #2a2a2f |

## Text

Applies to text objects and the text inside shapes, as the CSS variables `--upmade-text-caret-color`, `--upmade-text-caret-width`, `--upmade-text-selection-background-color`, and `--upmade-text-selection-color`. The caret is drawn over the text while it is edited: `caretWidth` wide on screen at every zoom level, blinking, and solid while the user types. `caretColor` is unset by default, so the caret takes the color of the text. An agent that types into a text or a shape draws its caret in its own `color` instead, see [`typeText`](./agent.md#typetext), and so does a collaborator who edits one, in their user `color`, see [Carets](../advanced/collaboration.md#carets). The browser's own caret, in `caretColor`, shows instead on phones and tablets, during IME composition, while text is selected, in forced-colors mode, in a line with right-to-left text, and at a line wrap, where the browser may show it at the end of one line or at the start of the next.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| caretColor | (unset: the text color) | (unset: the text color) |
| caretWidth | 2px | 2px |
| selectionBackgroundColor | #FF6AB5 | #FF6AB5 |
| selectionColor | #ffffff | #ffffff |

## Text Input

| Property | Light default | Dark default |
|----------|---------------|--------------|
| background | #ffffff | #141416 |
| borderColor | #dbdbdb | #34343a |
| borderRadius | 6px | 6px |
| focusBorderColor | #333333 | #FF6AB5 |
| hoverBorderColor | #cccccc | #45454c |
| labelColor | #333333 | #d4d4d8 |
| placeholderColor | #999999 | #71717a |
| selectionBackground | #FF6AB5 | #FF6AB5 |
| selectionColor | #ffffff | #ffffff |
| suffixBackground | #f5f5f5 | #232327 |
| suffixColor | #666666 | #a1a1aa |
| textColor | #333333 | #e4e4e7 |

## Titlebar

Applies to [object titlebars](../fundamentals/controls.md#object-titlebar). `height` and `offset` must be pixel values.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| activeBackgroundColor | #ffe8f4 | #3a1f2e |
| activeBorder | none | none |
| activeBoxShadow | none | none |
| activeButtonFilledBackgroundColor | #FF6AB5 | #FF6AB5 |
| activeIconColor | #FF6AB5 | #FF6AB5 |
| activeMutedTextColor | rgba(255, 106, 181, 0.6) | rgba(255, 106, 181, 0.6) |
| activeTextColor | #FF6AB5 | #FF6AB5 |
| backgroundColor | #f2f2f2 | #1f1f22 |
| border | none | none |
| borderRadius | 8px | 8px |
| boxShadow | none | none |
| buttonBorderRadius | 6px | 6px |
| buttonFilledBackgroundColor | #8e8e93 | #52525b |
| buttonFilledColor | #ffffff | #ffffff |
| buttonHoverBackgroundColor | rgba(0, 0, 0, 0.06) | rgba(255, 255, 255, 0.06) |
| buttonOutlineColor | currentColor | currentColor |
| buttonPressedBackgroundColor | rgba(0, 0, 0, 0.1) | rgba(255, 255, 255, 0.1) |
| buttonSize | 22px | 22px |
| focusRing | 2px solid #FF6AB5 | 2px solid #FF6AB5 |
| fontFamily | var(--upmade-global-font-family, sans-serif) | var(--upmade-global-font-family, sans-serif) |
| fontSize | 12px | 12px |
| fontWeight | 400 | 400 |
| gap | 4px | 4px |
| height | 28px | 28px |
| hoverBackgroundColor | #ededed | #26262a |
| iconColor | #6b6b6b | #a1a1aa |
| inputBackgroundColor | rgba(255, 255, 255, 0.9) | rgba(255, 255, 255, 0.08) |
| inputPadding | 3px 6px | 3px 6px |
| iconSize | 16px | 16px |
| mutedTextColor | #9a9a9a | #71717a |
| offset | 6px | 6px |
| paddingX | 6px | 6px |
| selectionBackgroundColor | #FF6AB5 | #FF6AB5 |
| selectionColor | #ffffff | #ffffff |
| textColor | #5f5f5f | #a1a1aa |
| titleFontWeight | 600 | 600 |
| transition | background-color 120ms ease, color 120ms ease | background-color 120ms ease, color 120ms ease |

## Titlebar Menu

Applies to the menu that the editor opens from a titlebar `menu` element, see [Object Titlebar](../fundamentals/controls.md#object-titlebar). The defaults match the context menu.

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| borderRadius | 12px | 12px |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.05), 0 6px 16px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45) |
| fontFamily | var(--upmade-global-font-family, sans-serif) | var(--upmade-global-font-family, sans-serif) |
| gap | 2px | 2px |
| itemBorderRadius | 12px | 12px |
| itemColor | #333333 | #e4e4e7 |
| itemFontSize | 14px | 14px |
| itemHeight | 32px | 32px |
| itemHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| itemPadding | 8px | 8px |
| maxWidth | 280px | 280px |
| minWidth | 140px | 140px |
| padding | 4px | 4px |

## Toolbar

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 8px 24px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45) |
| controlActiveBackgroundColor | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| controlColor | #000000 | #fafafa |
| controlHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| controlSelectedBackgroundColor | #0a0a0a | #FF6AB5 |
| controlSelectedColor | #ffffff | #ffffff |
| separatorColor | #ebebeb | #2e2e33 |

## Tooltip

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.05), 0 6px 16px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45) |
| color | #000000 | #fafafa |

## Utility Panel

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #e2e2e2 | #2a2a2f |
| buttonColor | #333333 | #d4d4d8 |
| buttonHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| separatorColor | hsl(0, 0%, 0%, 8%) | hsl(0, 0%, 100%, 10%) |

## Watermark

| Property | Light default | Dark default |
|----------|---------------|--------------|
| background | rgba(255, 255, 255, 0.9) | rgba(28, 28, 31, 0.9) |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.05), 0 6px 16px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 6px 16px rgba(0, 0, 0, 0.45) |
| color | #52525b | #a1a1aa |
| logoColor | #000000 | #0a0a0a |

`logoColor` is the colour of the Upmade mark in the badge. A theme that leaves it out gets a mark in the badge's `color`.

## Zoom Panel

| Property | Light default | Dark default |
|----------|---------------|--------------|
| backgroundColor | #ffffff | #1c1c1f |
| border | 1px solid #ebebeb | 1px solid #2e2e33 |
| borderRadius | 12px | 12px |
| boxShadow | 0 1px 2px rgba(16, 16, 24, 0.04), 0 8px 24px rgba(16, 16, 24, 0.07) | 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45) |
| buttonActiveBackgroundColor | hsl(0, 0%, 0%, 8.6%) | hsl(0, 0%, 100%, 10%) |
| buttonBorderRadius | 8px | 8px |
| buttonHoverBackgroundColor | hsl(0, 0%, 0%, 4.3%) | hsl(0, 0%, 100%, 6%) |
| buttonSize | 32px | 32px |
| gap | 4px | 4px |
| iconColor | #000000 | #fafafa |
| padding | 4px | 4px |