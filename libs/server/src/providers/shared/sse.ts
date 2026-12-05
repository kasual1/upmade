import { ANSWER_BROKE_OFF } from '../../errors';
import { ProviderError } from './post';

/**
 * Yields the data of each event of a server-sent events stream. A last event without the blank line after it is
 * yielded too; one cut off in the middle of its JSON fails in `parseEvent`. Event names are ignored: every provider
 * repeats the type in the data.
 */
export async function* readServerSentEvents(response: Response, displayName: string): AsyncGenerator<string> {
  if (!response.body) {
    throw new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${displayName}: the answer was empty.` });
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      // A line ends with CRLF, LF or CR. A CR at the end of a chunk can be the first half of a CRLF, so it waits.
      const text = `${buffer}${value ?? ''}`;
      const pendingCr = !done && text.endsWith('\r');
      buffer = (pendingCr ? text.slice(0, -1) : text).replace(/\r\n?/g, '\n') + (pendingCr ? '\r' : '');
      for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
        const data = dataOf(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (data) {
          yield data;
        }
      }
      if (done) {
        const data = dataOf(buffer);
        if (data) {
          yield data;
        }
        return;
      }
    }
  } finally {
    // Stops the download when the reader stops early, e.g. because the client went away.
    await reader.cancel().catch(() => undefined);
  }
}

function dataOf(event: string): string {
  return event
    .split('\n')
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).replace(/^ /, ''))
    .join('\n');
}

/** Parses the JSON of an event; a garbled event means the answer broke off. */
export function parseEvent<T>(data: string, displayName: string): T {
  try {
    return JSON.parse(data) as T;
  } catch (cause) {
    throw new ProviderError(ANSWER_BROKE_OFF, 502, { detail: `${displayName}: an event was not valid JSON.`, cause });
  }
}
