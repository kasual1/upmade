import type { UpmadeWidgetChangeOrigin, UpmadeWidgetErrorData, UpmadeWidgetJsonPatch } from './widget-protocol.interface';

export interface UpmadeWidgetUpdateOptions {
  /** Updates with the same group are one undo step until the person changes something else, such as a drag or typing. */
  group?: string;
  /** `false` keeps the update out of the undo history, for example fetched data. Updates of agents are always in it. */
  history?: boolean;
}

/** `patch` is exactly what changed since the last change that was reported. */
export type UpmadeWidgetUpdateResult = { patch: UpmadeWidgetJsonPatch; error?: undefined } | { error: UpmadeWidgetErrorData; patch?: undefined };

/** A change of a widget's data, made by anyone. */
export interface UpmadeWidgetDataChangeEvent {
  objectId: string;
  /** The difference to the last event of this widget. Empty if only the version changed. */
  patch: UpmadeWidgetJsonPatch;
  /** Frozen. Unchanged parts stay the same objects. */
  data: Readonly<Record<string, unknown>>;
  /** The version of the data, as the widget's definition counts it. */
  version: number;
  /** `history` stands for undo, redo, and agents' actions that were rolled back. */
  origin: Exclude<UpmadeWidgetChangeOrigin, 'self' | 'rejected'>;
}
