import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { json } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { createLogger, createServer, type Logger } from 'vite';
import { UpmadeWidgetBuildError } from '../errors.js';
import { DevPackage } from './dev-package.js';
import { DEV_PATHS, type DevError, type DevState } from './protocol.js';

/** The built page, see `page/`. */
const PAGE = fileURLToPath(new URL('./page/', import.meta.url));
const DEFAULT_PORT = 5190;

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export interface DevServerOptions {
  root: string;
  port?: number;
  /** The address to listen on, or `true` for all. Only this computer when omitted. */
  host?: string | boolean;
  open?: boolean;
  log(message: string): void;
  warn(message: string): void;
}

export interface DevServer {
  /** e.g. `http://localhost:5190/`. */
  url: string;
  close(): Promise<void>;
}

/** What the terminal shows after an update. */
function describeUpdate({ problems, widgets }: DevState, time: number): string {
  return problems.length
    ? problems.map(problem => `Error: ${problem}`).join('\n')
    : `Bundled ${widgets.map(({ id }) => id).join(', ')} in ${Math.round(time)} ms.`;
}

/** Serves a page with the widgets of the package in `root` and updates them when a file changes. */
export async function startDevServer({ root, port, host, open, log, warn }: DevServerOptions): Promise<DevServer> {
  const { NODE_ENV } = process.env;
  process.env.NODE_ENV = 'development';

  const listeners = new Set<ServerResponse>();
  const toEvent = (state: DevState) => `data: ${JSON.stringify(state)}\n\n`;
  let changedAt = performance.now();
  let lastEvent = '';
  const widgets = new DevPackage(root, state => {
    const event = toEvent(state);
    if (event !== lastEvent || state.problems.length) {
      (state.problems.length ? warn : log)(describeUpdate(state, performance.now() - changedAt));
    }
    if (event !== lastEvent) {
      lastEvent = event;
      listeners.forEach(response => response.write(event));
    }
  });

  const answer = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const { pathname, searchParams } = new URL(request.url!, 'http://localhost');
    const id = searchParams.get('widget') ?? '';
    const send = (type: string, body: string | Buffer | null) => {
      response.writeHead(body === null ? 404 : 200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      response.end(body ?? 'Not found');
    };
    const sendJson = (value: unknown) => send('application/json', value === null ? null : JSON.stringify(value));

    if (pathname === DEV_PATHS.events) {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      response.write(toEvent(widgets.state));
      listeners.add(response);
      response.on('close', () => listeners.delete(response));
    } else if (pathname === DEV_PATHS.content) {
      sendJson(widgets.getContent(id));
    } else if (pathname === DEV_PATHS.resource) {
      send('application/octet-stream', await widgets.getResource(id, searchParams.get('name') ?? ''));
    } else if (pathname === DEV_PATHS.options) {
      send(TYPES['.js']!, widgets.getOptions());
    } else if (pathname === DEV_PATHS.errors && request.headers['content-type'] === 'application/json') {
      const { widget, message, stack } = (await json(request)) as DevError;
      const source = await widgets.locate(widget, stack);
      const lines = [`${widget}: ${message}`, ...source.lines.map(({ text }) => `    ${text}`)];
      warn(stripVTControlCharacters(lines.join('\n')));
      sendJson(source);
    } else {
      const file = path.join(PAGE, pathname === '/' ? 'index.html' : path.posix.normalize(pathname));
      const type = TYPES[path.extname(file)];
      send(type ?? 'text/plain', type ? await readFile(file).catch(() => null) : null);
    }
  };

  const logger: Logger = { ...createLogger('warn'), info: message => log(message) };
  const server = await createServer({
    root,
    configFile: false,
    envDir: false,
    publicDir: false,
    appType: 'custom',
    customLogger: logger,
    optimizeDeps: { noDiscovery: true },
    server: {
      port: port ?? DEFAULT_PORT,
      host,
      open,
      cors: false,
      hmr: false,
      ws: false,
      watch: { ignored: [path.join(root, 'dist/**')] },
    },
    plugins: [
      {
        name: 'upmade-widget:dev',
        configureServer({ middlewares }) {
          middlewares.use((request, response, next) => {
            if (request.url!.startsWith(DEV_PATHS.editor)) {
              next();
              return;
            }
            answer(request, response).catch((error: Error) => {
              response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
              response.end(error.message);
              if (error instanceof UpmadeWidgetBuildError) {
                error.problems.forEach(problem => warn(`Error: ${problem}`));
              }
            });
          });
        },
      },
    ],
  });

  const refresh = async (...files: string[]) => {
    changedAt = performance.now();
    await widgets.refresh(...files);
    server.watcher.add(await widgets.getOutsideFiles());
  };
  server.watcher.on('all', (_event, file) => void refresh(path.resolve(root, file)));
  await refresh();
  await server.listen();
  server.printUrls();

  return {
    url: (server.resolvedUrls?.local[0] ?? server.resolvedUrls?.network[0])!,
    async close() {
      listeners.forEach(response => response.end());
      await server.close();
      if (NODE_ENV === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = NODE_ENV;
      }
    },
  };
}
