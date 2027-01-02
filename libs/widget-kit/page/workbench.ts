import type { UpmadeWidgetDefinition, UpmadeWidgetOptions } from '@upmade/core';
import type { DevWidget } from '../src/dev/protocol.js';
import type { Board } from './board.js';
import type { Log } from './log.js';
import type { SettingsStore } from './settings.js';

/** The widget that the page shows, as the panels see it. */
export interface Shown {
  widget: DevWidget;
  definition: UpmadeWidgetDefinition;
  /** From `widget.dev.ts`. */
  options: Partial<UpmadeWidgetOptions>;
}

/** What the panels work with. */
export interface Workbench {
  readonly board: Board;
  readonly log: Log;
  readonly settings: SettingsStore;
  /** `null` until the code could be bundled for the first time. */
  readonly shown: Shown | null;
  /** Services and servers from `widget.dev.ts` that are switched off, e.g. `service currency-rates`. */
  readonly disabled: Set<string>;
  /** Registers the widgets again, e.g. after a change of `disabled`. */
  register(): Promise<void>;
  /** Whether the widget is told that it can't change its data. */
  isReadOnly: boolean;
}

export interface Panel {
  readonly id: string;
  readonly label: string;
  readonly element: HTMLElement;
  /** Called when the widget, its data or its state has changed, and when the panel is opened. */
  update(): void;
}
