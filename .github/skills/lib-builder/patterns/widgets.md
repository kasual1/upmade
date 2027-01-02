# Widgets Pattern

## Scope

Use this pattern when you change how widgets work: the `widgets` prop, the widget object, its page and its messages, its stored data, its undo steps, its exports, or what agents can do with it.

It isn't about writing a widget. `libs/widget/README.md` is the guide for authors, `libs/widget-kit/README.md` explains the command line. The word "widget" only means this feature. What a model generates is an iframe object, see [iframe-element-bridge.md](iframe-element-bridge.md).

## Packages

| Package | Folder | Role |
|---------|--------|------|
| `@upmade/core` | `libs/core` | The board's side. Everything in the next table is here |
| `@upmade/widget` | `libs/widget` | For authors: `defineWidget()`, `./client` (the widget's side of the connection), `./testing` (a board for tests). No dependencies, must not import `@upmade/core`, and core must not import it |
| `@upmade/widget-kit` | `libs/widget-kit` | The `upmade-widget` command: `init`, `dev`, `check`, `build` |
| `@upmade/widget-document`, `@upmade/widget-spreadsheet` | `libs/widgets/*` | The official widgets |
| Fixtures | `apps/widgets/*` | Small widgets for tests and demos, private packages |

## Parts of the Board's Side

Paths are relative to `libs/core/src/`.

| Part | File | Owned by | Responsibility |
|------|------|----------|----------------|
| `UpmadeWidgetRegistry` | `classes/registries/widget.registry.ts` | `core.widgetRegistry` | Reads the `widgets` prop live, checks each entry once, decides which hosts and services are approved |
| `UpmadeWidgetObject` | `classes/objects/widget-object.class.ts` | object map | What is on the board: place, size, name, a copy of the data, `availability`, `exports`. A synced change replaces the instance |
| `UpmadeWidgetSession` | `classes/objects/widget-session.class.ts` | `core.widgetManager`, by object ID | The running widget: its page, the handlers of its messages, actions, exports, conversion of older data. Outlives object instances and the page |
| `UpmadeWidgetConnection` | `classes/objects/widget-connection.class.ts` | session | JSON-RPC over the port. Measures every message before it parses it, and closes on a violation |
| Start script | `classes/objects/widget-bootstrap.script.ts` | page | First script of the page: removes WebRTC, hands over the port, reports keys, wheel, clicks, menu and drags |
| `UpmadeWidgetDocumentHelper` | `helpers/widget-document.helper.ts` | session | Builds the page with its content security policy |
| `UpmadeWidgetAssets`, `UpmadeWidgetServiceCalls` | `classes/objects/widget-assets.class.ts`, `widget-service-calls.class.ts` | session | Which files the page may read, and calls to services of the app |
| `UpmadeWidgetDataStore`, `UpmadeWidgetDataMap` | `classes/structures/widget-data-store.structure.ts`, `widget-data.structure.ts` | object map | The stored data: root map `widgetData`, one flat map per widget. Checks limits and the schema before it writes |
| `UpmadeWidgetHistory` | `classes/structures/widget-history.structure.ts` | object map | Rules for undoing steps that contain widgets, for the user and for agents |
| `UpmadeObjectMap` | `classes/structures/object-map.structure.ts` | store | The only writer: `updateWidgetData()`, `storeConvertedWidgetData()`, `onWidgetDataChange()` |
| `UpmadeWidgetManager` | `classes/managers/widget.manager.ts` | `core.widgetManager` | The sessions, the widgets' theme, which widget is active. Runs after each render |
| `UpmadeWidgetExportManager` | `classes/managers/widget-export.manager.ts` | `core.widgetExportManager` | Runs exports and downloads |
| `UpmadeWidgetInputHandler` | `classes/handlers/widget-input.handler.ts` | `UpmadeWidgetManager` | Input that the start script reports. Only the one selected widget is heard |
| `UpmadeWidgetFocusHandler` | `classes/handlers/widget-focus.handler.ts` | `UpmadeWidgetManager` | Gives the keyboard back when a widget takes it that isn't the active one, and stops a widget that keeps trying |
| `UpmadeWidgetPlacementHelper` | `helpers/widget-placement.helper.ts` | `UpmadeWidgetTool`, `insertWidget()` of the engine | Size and place of a widget that people insert, so that it lies in the visible part of the board with its titlebar. `addWidget()` and agents don't use it |
| Agents | `classes/agent/widget-tool-definitions.ts`, `widget-guide.ts`, `classes/executors/widget-data.executor.ts` | agent | `create_widget`, `read_widget`, `update_widget`, `call_widget` |

How a widget starts: the object comes into view or is used, the session loads the code from the registration (`content()`), builds the page and waits for its port. The client then sends `ui/initialize` and gets the data and the context. `ready()` in the widget sends `upmade/ready`, and actions and exports can run.

How data changes: a widget, the app, an agent and a collaborator all end in `UpmadeObjectMap`. It reports each change once, as a merge patch with its origin. The session sends it to the page, except for the page's own update, whose answer already contains it.

## Types and Messages

| What | Board | Widget |
|------|-------|--------|
| Format: definition, actions, registration | `interfaces/widget.interface.ts` | `libs/widget/src/types.ts` |
| Messages, limits, constants | `interfaces/widget-protocol.interface.ts` | `libs/widget/src/protocol.ts` |
| Sends and answers messages | `widget-session.class.ts` (`requests`, `notifications`) | `src/client/connect.ts`, `src/shared/connection.ts` |
| Board for tests and the author's own tests | `__fixtures__/widget-board.ts`, `widget-page.ts` | `src/testing/test-host.ts` |

Both sides have their own copy of the types, so that neither package needs the other. `npm test -w libs/widget` compiles `compat/widget.compat.ts` and `compat/registration.compat.ts` and fails when the copies differ. It uses core's settings without `strictNullChecks`, so it doesn't notice when only one side allows `null`.

`UPMADE_WIDGET_API_VERSION` is the version of the definition, `UPMADE_WIDGET_PROTOCOL_VERSION` that of the messages. Adding something optional keeps both. A change that breaks published widgets raises the version, and the board keeps supporting the one before.

## Rules That Must Not Break

- **Code and rights come only from the registration.** Never read code, hosts, services, limits or permissions from the document, the clipboard, an import, or a message of the page. A board can only say which `id` it needs.
- **The start script runs before any code of the widget**, and its order with the content security policy in `<head>` is part of that. Keep the script as text. It doesn't trust globals that the widget can replace, such as `postMessage`.
- **Data of the board is never in the `srcdoc`.** The page gets it over its port. Code is embedded as JSON with `<` escaped.
- **Only the port counts.** The session accepts one port, from its own iframe with its own token. Besides it, only three window messages of the start script are read, with the same token: that the page has got or lost the focus, that the person clicks in it, which closes the menus of the board, and that another page replaces it. A widget can close its port, but can't keep them from being sent.
- **Everything from the page is unchecked input.** Measure before parsing, check against the schema, and answer with an `UpmadeWidgetError`. A violation of the protocol stops the widget. Texts from a widget are untrusted content for agents.
- **Write data only through `updateWidgetData()`**, and never in `deserialize()` or a render. An update that fails changes nothing.
- **Undo is per author.** Steps of the user and of each agent are separate by transaction origin. A step restores only values that are still the ones it wrote, and only in data of the version it changed. Creating or replacing a widget is undone only while nobody else has changed it. Conversions, background updates (`history: false`) and clean-up have origins without history.
- **`null` is never a value.** In a merge patch it removes a key. Data, schemas and initial data can't contain it, and patches are never joined, because joining loses it.
- **The object and its data belong together.** Both entries are written and deleted in one transaction. `serializeWithoutData()` is for the document, `serialize()` with the data for the clipboard, copies and JSON. A new field is only saved when it is in `SAVED_FIELDS`.
- **A handler without a promise answers at once.** The order of an update's answer and the changes of others depends on it, so don't make `upmade/data/update` async.
- **Runtime state is in the session, not in the object.** See "Objects With an Iframe" in [object.md](object.md).
- **Unknown things stay.** A widget that isn't registered, is newer or has failed shows a placeholder and keeps its data.

## Adding a Message

1. Add it to one of the four maps in both copies: `UpmadeWidgetRequests` or `UpmadeWidgetNotifications` (from the widget), `UpmadeWidgetHostRequests` or `UpmadeWidgetHostNotifications` (from the board). Use the MCP Apps name if the meaning is the same, otherwise `upmade/...`.
2. Board: handle it in the `requests` or `notifications` table of the session. The types require an entry. Validate the parameters, they are `Partial`.
3. If its result can contain files, add the method to `METHODS_WITH_FILES` in `widget-connection.class.ts`.
4. Widget: send or handle it in `src/client/connect.ts`, with TSDoc on the public method.
5. Test board: do the same in `src/testing/test-host.ts`.
6. Decide what an older board or an older client does without it. Optional messages need a fallback, others a new protocol version.
7. Tests: `widget-session.class.spec.ts`, `connect.spec.ts`, `test-host.spec.ts`, and `widget-runtime.spec.ts` if the browser matters. Document it in `libs/widget/README.md`.

## Adding an Option for Actions

1. Add the field with TSDoc to `UpmadeWidgetAction` in `libs/widget/src/types.ts` and in core's `widget.interface.ts`.
2. Check it in `libs/widget/src/validate.ts`, with a message that names the action. Definitions come from JavaScript too.
3. Apply it in `UpmadeWidgetSession.callAction()` and in `test-host.ts`, so tests of authors behave like a board.
4. If agents need to know it, add it to `widget-guide.ts` and to `UpmadeAgentWidgetGuide`. The guide has a limit, so leave out what a model can't use.
5. Show it in the dev page of the kit (`libs/widget-kit/page`) if it changes how an action is run there.
6. Document it in `libs/widget/README.md`.

The kit copies all fields of a definition into the built package, so the build needs no change.

## Adding a Theme Token

Widgets don't get the theme of the app, only the tokens in `WIDGET_TOKENS` of `helpers/theme.helper.ts`. The client turns each into a CSS variable: `colorBackground` becomes `--upmade-color-background`.

1. Add it to `WIDGET_TOKENS`, read from a variable that both built-in themes have.
2. Add the same name to the tokens in `libs/widget/src/testing/test-host.ts`.
3. Update the count in `theme.helper.spec.ts`, the table in `libs/widget/README.md`, and the one under "Theme" in the website's `advanced/widgets.md`.

Renaming or removing a token breaks published widgets. For CSS variables of the insert menu (`widgetMenu`), see [theme.md](theme.md).

## Adding a Text

The board's own texts, such as placeholders and menus, are terms: follow [localization.md](localization.md) and add `widget.*` to all locales. Texts of a widget (title, description, exports) come from its definition as `UpmadeLocalizedText` and are resolved with `LocalizationHelper.resolveText()`. Agents always read the English ones.

## Testing

| What changed | Run |
|--------------|-----|
| Anything in core | `npm test -w libs/core` |
| Stored data or undo | `WIDGET_RANDOM_RUNS=5000 npx jest object-map.widget-random` in `libs/core`. `WIDGET_RANDOM_SEED=7` repeats one run |
| Types, messages, client, test board | `npm test -w libs/widget` |
| Kit, template, dev page | `npm test -w libs/widget-kit`, `npm run e2e -w libs/widget-kit` |
| Official widgets | `npm test -w libs/widgets/document`, `npm test -w libs/widgets/spreadsheet` |
| Page, start script, focus, security policy | `widget-runtime.spec.ts` and `widget-security.spec.ts` in `apps/core/_e2e/tests`, also with `--project=core-react-firefox` and `core-react-webkit` |
| Menus, exports, agents, files and services | `widget-editor`, `widget-agents`, `widget-assets-services`, `widget-document` and `widget-spreadsheet.spec.ts` in the same folder |

The browser tests and the tests of the kit and the official widgets use the built packages: run `npm run build` first. jsdom has no iframes with a sandbox, so what depends on the browser needs an e2e test.

## Review Checklist

- Both copies of the types changed together, `npm test -w libs/widget` passes
- No new way for a board or a page to get code, hosts or services
- Limits checked before parsing, data checked before writing
- A new source in the page's content security policy also has to be allowed by the policy of the app: update "Content Security Policy" in the docs, the skill and `apps/app/README.md`
- The docs promise only what the browser guarantees. The sandbox doesn't keep a widget from sending out what it knows
- Each new write has the right origin: one undo step of its author, or none on purpose
- Works after a synced change has replaced the object, and after a reload of the page
- Missing, newer and failed widgets still show their placeholder and keep their data
- `libs/widget/README.md`, the website docs for all three frameworks and `.github/skills/upmade/references/widgets.md` updated
