import { UPMADE_WIDGET_PORT } from '../protocol';
import type { WidgetPort } from '../shared/connection';

const WAIT = 5000;
const INTERVAL = 50;

/** Takes the port that the board's start script, or a test host, left for this page. */
export async function takePort(): Promise<WidgetPort> {
  const key = Symbol.for(UPMADE_WIDGET_PORT);
  const scope = globalThis as { [key: symbol]: WidgetPort | undefined };
  for (let waited = 0; !scope[key]; waited += INTERVAL) {
    if (waited >= WAIT) {
      throw new Error(
        '[Upmade widget] No board found. connect() works once per page, inside a widget on an Upmade board. ' +
          'In unit tests, call createTestHost() from @upmade/widget/testing first.',
      );
    }
    await new Promise(resolve => setTimeout(resolve, INTERVAL));
  }
  const port = scope[key];
  delete scope[key];
  return port;
}
