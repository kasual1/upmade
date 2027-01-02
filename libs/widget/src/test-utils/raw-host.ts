import {
  UPMADE_WIDGET_PORT,
  type UpmadeWidgetHostNotifications,
  type UpmadeWidgetHostRequests,
  type UpmadeWidgetNotifications,
  type UpmadeWidgetRequests,
} from '../protocol';
import { Connection, type ConnectionHandlers } from '../shared/connection';
import { createPortPair } from '../testing/port-pair';
import type { UpmadeWidgetContext } from '../types';

export const context: UpmadeWidgetContext = {
  theme: { name: 'light', isDark: false, tokens: { colorText: '#111', fontFamily: 'serif' } },
  locale: 'en',
  name: 'Checklist',
  readOnly: false,
  active: true,
  canUndo: false,
  canRedo: false,
  size: { width: 320, height: 400 },
};

type Handlers = ConnectionHandlers<UpmadeWidgetRequests, UpmadeWidgetNotifications>;

/** A board that does only what a test tells it to, and records every message. */
export function createRawHost(
  data: Record<string, unknown>,
  requests: Partial<Handlers['requests']> = {},
  notifications: Handlers['notifications'] = {},
) {
  const [port, pagePort] = createPortPair();
  (globalThis as { [key: symbol]: unknown })[Symbol.for(UPMADE_WIDGET_PORT)] = pagePort;
  const messages: unknown[] = [];
  const connection = new Connection<
    UpmadeWidgetHostRequests,
    UpmadeWidgetHostNotifications,
    UpmadeWidgetRequests,
    UpmadeWidgetNotifications
  >(port, {
    requests: {
      'ui/initialize': () => ({
        protocolVersion: 1,
        widget: { id: 'acme.checklist', objectId: 'w1' },
        data,
        context,
        services: ['translate'],
      }),
      ...requests,
    } as Handlers['requests'],
    notifications,
  });
  const receive = port.onmessage!;
  port.onmessage = event => {
    messages.push(event.data);
    receive(event);
  };
  /** The method and params of every message of this method. */
  const sent = <Method extends string>(method: Method) =>
    messages
      .map(message => JSON.parse(Array.isArray(message) ? message[0] : message))
      .filter(message => message.method === method)
      .map(message => message.params);
  return { connection, messages, sent };
}

/** Lets everything that is already on its way arrive. */
export async function arrive(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}
