/*
 * Fails to compile when @upmade/core's copies of the widget format and the protocol drift from this package's. Run by
 * `npm test` (tsc -p tsconfig.compat.json).
 *
 * Compiled with core's settings (strictNullChecks off, because core doesn't compile with it), so a field turning
 * nullable is not caught. Added, removed and retyped fields are, optional ones included.
 */
import type * as CoreProtocol from '../../core/src/interfaces/widget-protocol.interface';
import type * as Core from '../../core/src/interfaces/widget.interface';
import type * as Protocol from '../src/protocol';
import type * as Widget from '../src/types';

type Assert<T extends true> = T;
type Extends<A, B> = [A] extends [B] ? true : false;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** Every field required at any depth. Otherwise a missing optional field would still be assignable. */
type Complete<T> = T extends ((...args: never[]) => unknown) | Blob | Uint8Array
  ? T
  : T extends object
    ? { [Key in keyof T]-?: Complete<T[Key]> }
    : T;
type Matches<A, B> = Same<Complete<A>, Complete<B>>;

/** A widget that uses every part of the format. */
interface Sample {
  data: { title: string; items: { [id: string]: { text: string; done: boolean } } };
  actions: { add_items: { input: { texts: string[] }; output: { added: number } }; clear: {} };
  services: { rates: { input: { base: string }; output: { usd: number } } };
  exports: 'csv' | 'pdf';
  resources: 'pdf';
}

export type FormatChecks = [
  Assert<Matches<Core.UpmadeWidgetTypes, Widget.UpmadeWidgetTypes>>,
  Assert<Same<Core.UpmadeJsonSchema, Widget.UpmadeJsonSchema>>,
  Assert<Same<Core.UpmadeLocalizedText, Widget.UpmadeLocalizedText>>,
  Assert<Same<Core.UpmadeWidgetPatch<Sample>, Widget.UpmadeWidgetPatch<Sample>>>,
  Assert<Matches<Core.UpmadeWidgetAction, Widget.UpmadeWidgetAction>>,
  Assert<Matches<Core.UpmadeWidgetContent, Widget.UpmadeWidgetContent>>,
  Assert<Same<Core.UpmadeWidgetActionName<Sample>, Widget.UpmadeWidgetActionName<Sample>>>,
  Assert<Same<Core.UpmadeWidgetActionInput<Sample, 'add_items'>, Widget.UpmadeWidgetActionInput<Sample, 'add_items'>>>,
  Assert<
    Same<Core.UpmadeWidgetActionOutput<Sample, 'add_items'>, Widget.UpmadeWidgetActionOutput<Sample, 'add_items'>>
  >,
  Assert<Matches<Core.UpmadeWidgetDefinition<Sample>, Widget.UpmadeWidgetDefinition<Sample>>>,
  // What an author exports, an app registers.
  Assert<Extends<Widget.UpmadeWidgetDefinition<Sample>, Core.UpmadeWidgetRegistration>>,
];

export type ProtocolChecks = [
  // The constants, with their values.
  Assert<Same<typeof CoreProtocol.UPMADE_WIDGET_API_VERSION, typeof Protocol.UPMADE_WIDGET_API_VERSION>>,
  Assert<Same<typeof CoreProtocol.UPMADE_WIDGET_PROTOCOL_VERSION, typeof Protocol.UPMADE_WIDGET_PROTOCOL_VERSION>>,
  Assert<Same<typeof CoreProtocol.UPMADE_WIDGET_BRAND, typeof Protocol.UPMADE_WIDGET_BRAND>>,
  Assert<Same<typeof CoreProtocol.UPMADE_WIDGET_PORT, typeof Protocol.UPMADE_WIDGET_PORT>>,
  Assert<Same<typeof CoreProtocol.UPMADE_WIDGET_PORT_MESSAGE, typeof Protocol.UPMADE_WIDGET_PORT_MESSAGE>>,
  Assert<Same<typeof CoreProtocol.UPMADE_WIDGET_ERROR, typeof Protocol.UPMADE_WIDGET_ERROR>>,
  Assert<Same<typeof CoreProtocol.UPMADE_WIDGET_LIMITS, typeof Protocol.UPMADE_WIDGET_LIMITS>>,
  // What both sides send.
  Assert<Same<CoreProtocol.UpmadeWidgetMessage, Protocol.UpmadeWidgetMessage>>,
  Assert<Matches<CoreProtocol.UpmadeWidgetRequests, Protocol.UpmadeWidgetRequests>>,
  Assert<Matches<CoreProtocol.UpmadeWidgetNotifications, Protocol.UpmadeWidgetNotifications>>,
  Assert<Matches<CoreProtocol.UpmadeWidgetHostRequests, Protocol.UpmadeWidgetHostRequests>>,
  Assert<Matches<CoreProtocol.UpmadeWidgetHostNotifications, Protocol.UpmadeWidgetHostNotifications>>,
  Assert<Same<CoreProtocol.UpmadeWidgetInput, Protocol.UpmadeWidgetInput>>,
  // The parts of the messages.
  Assert<Matches<CoreProtocol.UpmadeWidgetContext, Widget.UpmadeWidgetContext>>,
  Assert<Matches<CoreProtocol.UpmadeWidgetErrorData, Widget.UpmadeWidgetErrorData>>,
  Assert<Same<CoreProtocol.UpmadeWidgetErrorCode, Widget.UpmadeWidgetErrorCode>>,
  Assert<Same<CoreProtocol.UpmadeWidgetChangeOrigin, Widget.UpmadeWidgetChangeOrigin>>,
];
