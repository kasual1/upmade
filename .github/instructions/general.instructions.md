### Project Overview
Upmade is a component library for creating interactive sketches and drawings in web applications on an infinite canvas. It provides a simple API for handling user input, rendering graphics, and managing state.
It is built with Stencil and has wrappers for Angular, React, and Vue.

### General Folder Structure
Upmade is a monorepo containing the core library and its framework-specific wrappers. The core functionality is built with Stencil, and wrappers are provided for Angular, React, and Vue.

- **`libs/core`**: `@upmade/core`, a plain TypeScript package (no Stencil) holding the business logic, canvas entities, providers, managers, helpers, interfaces, themes and locales. `@upmade/engine` and `@upmade/editor` depend on it and keep it external in their builds, so apps get one copy of every class.
- **`libs/server`**: `@upmade/server`, a dependency-free server package (no browser code, no Node-only APIs) that answers the chat box's requests: `createChatHandler()` plus `anthropic()`, `openai()` and `gemini()` adapters that convert Upmade's chat protocol to each provider's API and stream the answer back. Runs on Node (`handler.node(req, res)`) and on Web-standard runtimes (`handler(request)`).
- **`libs/widget`**: `@upmade/widget`, a dependency-free package for people who build widgets: `defineWidget()`, the client that runs inside the widget (`./client`) and a board for tests (`./testing`). It has its own copy of the format and the messages in `libs/core/src/interfaces/widget*.interface.ts`. `npm test` there fails when the copies differ.
- **`libs/widget-kit`**: `@upmade/widget-kit`, the `upmade-widget` command (`init`, `dev`, `check`, `build`).
- **`libs/widgets/document`**, **`libs/widgets/spreadsheet`**: The official widgets, `@upmade/widget-document` and `@upmade/widget-spreadsheet`.
- **`libs/engine/core`**: The engine Stencil library with the engine component and its internal child components. It imports all logic from `@upmade/core` and re-exports it.
- **`libs/engine/angular`**, **`libs/engine/react`**, **`libs/engine/vue`**: Framework-specific wrapper package slots for engine-only consumption.
- **`libs/editor/core`**: The editor package slot for the higher-level UI shell.
- **`libs/editor/angular`**, **`libs/editor/react`**, **`libs/editor/vue`**: Framework-specific wrapper libraries for editor consumption.
- **`apps/demos/*`**: Demo applications for each framework, useful for testing and showcasing features.
- **`apps/widgets/*`**: Small widgets for demos, docs and tests. Private packages, never published.
- **`apps/core/*`**: Core harness applications for e2e testing framework integrations.
- **`apps/website`**: The Docusaurus-based documentation website.

### Core Folder Structure
The logic lives in `libs/core/src`; the Stencil components live in `libs/engine/core/src/components`.

- **`src/classes`**: Houses TypeScript classes that encapsulate core logic and functionality of the library.
    - **`src/classes/tools`**: Contains classes for different drawing tools (e.g., pencil, eraser, text, image).
    - **`src/classes/objects`**: Contains classes for different drawable objects (e.g., objects, images, text elements).
    - **`src/classes/handlers`**: Contains event handlers for user interactions.
    - **`src/classes/structures`**: Contains data structures for efficiently managing objects rendered on the canvas.
    - **`src/classes/registries`**: Contains registries allowing dynamic registration of tools, icons, fonts etc.
    - **`src/classes/core`**: Contains core classes and utilities that are used throughout the library.
        - **`src/classes/core/store`**: Contains classes and utilities for state management.
        - **`src/classes/core/viewport`**: Contains classes and utilities for managing the canvas viewport.
        - **`src/classes/core/workspace`**: Contains classes and utilities for managing the workspace.
        - **`src/classes/core/core`**: Encapsulates core functionalities like database, history, store, viewport.
        - **`src/classes/core/yjs-document`**: Contains classes and utilities for collaborative features and persisting data to indexeddb using Yjs.
- **`libs/engine/core/src/components`**: Contains all engine Stencil components, each in its own folder with related files (e.g., `.tsx`, `.css`, `.spec.ts`).
- **`src/configs`**: Contains default configuration files for tools, objects, and the core library.
- **`src/helpers`**: Contains utility functions and helpers used across the library.
- **`src/interfaces`**: Contains TypeScript interfaces and types for type safety and code clarity.

### Coding Conventions
- Follow consistent naming conventions for files, classes, methods, and variables.
- All classes inside `libs/core` and `libs/engine/core` should be prefixed with `Upmade` but their filenames should not have the prefix.

### Unit Testing
- Unit test files use the `.spec.ts` extension and should be placed in the same directory as the file they are testing (e.g., `my-class.ts` and `my-class.spec.ts` should be in the same folder).

### E2E Testing
- Core e2e tests live in `apps/core/_e2e/tests`; docs-facing demo e2e tests live in `apps/demos/_e2e/tests`.
- Screenshot baselines live beside their owning e2e project under `apps/core/_e2e/screenshots` or `apps/demos/_e2e/screenshots`.
- Tests use the Page Object Model (POM) pattern.
- Tests exclusively use page object classes to interact with the application.
- E2E tests have a strong focus on Playwright screenshot testing.

### Theming
Upmade uses a CSS custom property (CSS variables) based theming system. All themeable properties are defined as `--upmade-*` CSS variables in component stylesheets.

- **Theme Interface Generation**: Run `node scripts/generate-theme-interface.js` to find all `--upmade-*` variables in the sources and add the missing ones to the `UpmadeTheme` interface in `libs/core/src/interfaces/theme.interface.ts`, grouped by category (e.g., toolbar, menu, dialog). It keeps what is there and only reports keys that nothing reads.
- **Theme Definitions**: Theme presets are defined in `libs/core/src/themes/` (e.g., `light-theme.ts`, `dark-theme.ts`) and implement the `UpmadeTheme` interface.
- **Adding New Theme Variables**: When adding new CSS variables to components, re-run the generation script and update the theme files accordingly.
