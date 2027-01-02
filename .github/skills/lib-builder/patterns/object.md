# Object Pattern

## Location

`libs/core/src/classes/objects/`

## Base Class

All canvas objects extend `UpmadeBaseObject<T>` where `T` is the mounted DOM element type.

```typescript
import { UpmadeBaseObject } from './base-object.class';
import { UpmadeCore } from '../core/core.class';

export class MyObject extends UpmadeBaseObject<HTMLElement> {
  override __class__: string = 'MyObject';

  static override create(core: UpmadeCore): MyObject {
    const object = new MyObject();
    object._core = core;
    object.id = object.generateId();
    object.workspaceId = core.store.state.activeWorkspace!.id;
    object.userId = core.user?.id;
    object.scale = core.store.state.scale;
    return object;
  }
}
```

## Required Properties

| Property | Purpose |
|----------|---------|
| `__class__` | String identifier for serialization/revival |
| `id` | Unique UUID |
| `workspaceId` | Workspace this object belongs to |
| `userId` | Creator user ID |
| `scale` | Scale at creation time |
| `width` / `height` | Dimensions |
| `x` / `y` | Position on canvas |
| `zIndex` | Layer order |
| `opacity` | Transparency (0–1) |
| `rotationDegrees` | Rotation angle |

## Factory Method

Objects use a static `create(core)` factory — never construct directly outside the class. The factory:

1. Instantiates the object
2. Assigns `_core` reference
3. Generates a unique ID
4. Sets workspace and user context
5. Sets initial scale from current viewport
6. Returns fully initialized instance

## Serialization

Objects implement `UpmadeSerializable`:

```typescript
override serialize(): Record<string, unknown> {
  return {
    ...super.serialize(),
    __class__: this.__class__,
    customProp: this.customProp,
  };
}

override deserialize(data: Record<string, unknown>): void {
  super.deserialize(data);
  this.customProp = data['customProp'] as string;
}
```

## Revival

The `UpmadeReviver` uses `__class__` to reconstruct the correct instance during deserialization (e.g., from Yjs doc or localStorage). A new class has to be added there.

An object with a `__class__` the reviver doesn't know, for example from a later version, becomes an `UpmadeUnknownObject`. It keeps the stored value, saves it unchanged except for its place, size, layer and name, and shows a placeholder. So:

- Boards with a new type of object stay readable in this version and later ones, and nothing is lost when people work on them
- Code that goes through all objects has to expect unknown ones. They can be moved and deleted, but not copied. JSON exports contain them as they are stored, imports skip them, and both warn
- A later version that adds a type must accept objects whose place or size was changed by a version that didn't know the type

## Rendering

Objects are rendered in `upmade-engine.tsx`. The engine iterates over `store.objects` and renders each based on its class (`object instanceof UpmadeText`, …) using conditional blocks.

## Loading State

Loading is generic and owned by the base class: `isLoading` (default `false`, serialized and synced) and `setLoading(isLoading)` live on `UpmadeBaseObject`, and every object config accepts `isLoading?: boolean`. `setLoading()` no-ops when unchanged, otherwise calls `update()` and `_core.rerender()`. The engine draws `<div class="upmade-loading-placeholder">` inside the object's `.object` wrapper (after the type-specific content, before selection UI; not for selection groups or selection boxes), covering `totalWidth` × `totalHeight`. It keeps `pointer-events: auto` so the object can still be selected and moved while its content can't be used. Its look comes from the `loadingPlaceholder` theme tokens (`--upmade-loading-placeholder-*`, see [theme.md](theme.md)).

Objects must not render their own loading content or override `setLoading()` — keep the content mounted underneath and let the engine draw the placeholder.

## Mounting

Objects receive a DOM element ref via `mount(el)` for direct DOM access when needed.

## Objects With an Iframe

Objects that show a page in an iframe extend `UpmadeFrameObject` (`frame-object.class.ts`, abstract), as `UpmadeIframeObject` and `UpmadeWidgetObject` do (for widgets, see [widgets.md](widgets.md)). The base mounts the iframe, loads and reveals the page, switches pointer events with `setIsInteractive()`, and hands the iframe to the instance that replaces the object. Subclasses define:

| Member | Purpose |
|--------|---------|
| `title` | The iframe's `title` |
| `sandboxAttribute` | The iframe's `sandbox`, `allow-scripts` by default |
| `buildDocument()` | The HTML of the page |
| `documentKey` | Identifies the page, including its sandbox. A replaced instance loads the page again only if its key differs |
| `keepsDocumentOnRemount` | Whether mounting again on an iframe that still shows the page keeps it (default), or loads it again as `UpmadeIframeObject` does |
| `onIframeAttached()` / `onIframeDetached()` | Connect to the page and disconnect from it. Called on mount and unmount, and when one instance replaces another |

- The engine renders every `UpmadeFrameObject` in its iframe layer. Check for the base class when the code is about iframes in general, and for the subclass when it is about its own content.
- Runtime state must not be a field of the object, or `serialize()` tries to clone it. Keep it in a `WeakMap` by iframe or object.
- `UpmadeFrameObject` is an engine internal: exported from `@upmade/core`, but not from the framework wrappers.

## Theme-Aware Colors

Use `ThemeAwareColor` for colors that change with the theme:

```typescript
import { ThemeAwareColor } from '../../constants/color-palette.constants';

object.backgroundColor = {
  light: 'var(--upmade-my-object-bg)',
  dark: 'var(--upmade-my-object-bg)',
} as ThemeAwareColor;
```

Colors are resolved at render time via `UpmadeColorHelper.resolveThemeColor()`.

## Conventions

- File name: `<type>.class.ts` (e.g., `connector.class.ts`)
- Always provide `__class__` as a string literal matching the class name
- Use the factory pattern — no public constructors
- Keep rendering logic in the engine component, not in the object class
- Use the base `isLoading` / `setLoading()` for loading state instead of custom loading content
