# Tool Pattern

## Location

`libs/core/src/classes/tools/`

## Base Class

All tools extend `UpmadeBaseTool` which implements `UpmadeTool` and `UpmadeSerializable`.

```typescript
import { UpmadeBaseTool } from './base-tool.class';
import { UpmadeCore } from '../core/core.class';

export class MyTool extends UpmadeBaseTool {
  override name = 'my-tool';
  override toolType = 'my-tool' as const;

  constructor(core: UpmadeCore) {
    super(core);
  }
}
```

## Required Interface

| Method | Purpose |
|--------|---------|
| `handlePointerDown(event)` | Start of interaction (click/touch/pen) |
| `handlePointerMove(event)` | During drag or hover |
| `handlePointerUp(event)` | End of interaction |
| `handleWheel(event)` | Scroll/zoom |
| `onActivate()` | Tool selected — initialize state |
| `onDeactivate()` | Tool deselected — cleanup |
| `serialize()` | Return plain object for persistence |
| `deserialize(data)` | Restore state from plain object |

`toolType` is how the rest of the code recognizes a tool, because it survives minification. Add a new one to `UpmadeToolType` in `interfaces/tool-type.interface.ts`.

## Existing Tools

| Tool | `toolType` | Notes |
|------|------------|-------|
| `UpmadeSelectionTool` | `selection` | Select, move, resize, rotate |
| `UpmadeBrushTool`, `UpmadeEraserTool`, `UpmadeLineTool`, `UpmadeShapeTool`, `UpmadeTextTool`, `UpmadeImageTool` | `brush`, `eraser`, `line`, `shape`, `text`, `image` | |
| `UpmadeWidgetTool` | `widget` | Places the widget in its `widget` property: a click in its own size, a drag in the size that was dragged. Toolbar items for it come from `createWidgetToolbarItem()`, see [widgets.md](widgets.md) |

## Lifecycle

1. Tool is registered via `UpmadeToolRegistry`, which creates it
2. User selects tool → `onActivate()` called
3. Pointer events dispatched to active tool
4. User switches tool → `onDeactivate()` called

## Conventions

- Tool name must be kebab-case: `'brush-tool'`, `'selection-tool'`
- File name: `<name>.class.ts` (e.g., `laser-pointer-tool.class.ts`)
- Access core services via `this._core` (store, viewport, engine)
- Create objects via static factory: `MyObject.create(this._core)`
- Push created objects to store: `this._core.store.objects.add(object)`
- Use `this._core.store.state.scale` for coordinate transforms

## Serialization

```typescript
override serialize(): Record<string, unknown> {
  return {
    __class__: this.__class__,
    name: this.name,
    color: this.color,
    size: this.size,
  };
}

override deserialize(data: Record<string, unknown>): void {
  this.color = data['color'] as string;
  this.size = data['size'] as number;
}
```

## Tool Configuration

If the tool has user-configurable options (color, size, opacity), expose them as public properties and serialize/deserialize them. The toolbar UI binds to these properties. The type of the options goes into `UpmadeToolConfig` in `interfaces/tool.interface.ts` and into `UpmadeToolbarItem.config`.

## Registration

The registry takes the class and creates the tool:

```typescript
core.toolRegistry.registerTool('my-tool', MyTool);
```

The editor registers the tools of its `toolbarItems`. An item names its tool, and can have an `icon` or an `iconSrc` (an image as a URL), and a `label` (a term key or any other text) as its accessible name and tooltip. Without a `label`, the name is made from `name`.
