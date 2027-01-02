import { UPMADE_WIDGET_CHECK_MESSAGE } from '../classes/objects/widget-bootstrap.script';
import { UpmadeWidgetObject } from '../classes/objects/widget-object.class';
import { UPMADE_WIDGET_PORT_MESSAGE } from '../interfaces/widget-protocol.interface';

// The page of a widget for specs without a browser: an iframe that runs nothing, and the page's end of the port.

/** One end of a port, with the other end in the same realm as the spec. */
export class TestPort {
  onmessage: ((event: { data: any }) => void) | null = null;
  isClosed = false;
  other!: TestPort;

  static createPair(): [TestPort, TestPort] {
    const pair: [TestPort, TestPort] = [new TestPort(), new TestPort()];
    [pair[0].other, pair[1].other] = [pair[1], pair[0]];
    return pair;
  }

  postMessage(data: unknown): void {
    queueMicrotask(() => {
      if (!this.isClosed) {
        this.other.onmessage?.({ data });
      }
    });
  }

  close(): void {
    this.isClosed = true;
    this.other.isClosed = true;
  }
}

/** Runs everything that is waiting, such as the messages of the ports. */
export async function settle(): Promise<void> {
  for (let round = 0; round < 20; round++) {
    await Promise.resolve();
  }
}

export class WidgetPage {
  readonly iframe: HTMLIFrameElement & { srcdoc: string };
  /** What the board sent to the window of the page, without its questions whether the page is still there. */
  readonly windowMessages: any[] = [];
  /** Whether another page is in the iframe, which doesn't answer these questions. */
  isReplaced = false;
  /** Everything the page received over its port, in order. */
  readonly received: any[] = [];
  port: TestPort | null = null;
  /** Answers the requests of the board. */
  answer: (method: string, params: any) => unknown = () => ({});

  private _nextId = 1;
  private readonly _open = new Map<number, { resolve: (result: any) => void; reject: (error: any) => void }>();

  constructor() {
    this.iframe = document.createElement('iframe') as any;
    Object.defineProperty(this.iframe, 'contentWindow', { value: { postMessage: (message: any) => this.receiveWindowMessage(message), focus: () => undefined } });
  }

  /** Puts a widget of the board into a page. The page has loaded but hasn't called `connect()`. */
  static async open(object: UpmadeWidgetObject): Promise<WidgetPage> {
    const page = new WidgetPage();
    object.session.start();
    object.mount(page.iframe);
    await settle();
    await page.load();
    return page;
  }

  /** Puts a widget into a page that is connected and ready. */
  static async openReady(object: UpmadeWidgetObject, answer?: WidgetPage['answer']): Promise<WidgetPage> {
    const page = await WidgetPage.open(object);
    page.answer = answer ?? page.answer;
    await page.connect();
    return page;
  }

  /** What the start script sends with the port. */
  get token(): string | undefined {
    return /token: '(\w+)'/.exec(this.iframe.srcdoc ?? '')?.[1];
  }

  /** Runs the start script of the page in the iframe. */
  async load(): Promise<void> {
    this.sendPort();
    this.iframe.dispatchEvent(new Event('load'));
    await settle();
  }

  sendPort({ token = this.token, source = this.iframe.contentWindow }: { token?: string; source?: unknown } = {}): TestPort {
    const [port, other] = TestPort.createPair();
    const event = Object.assign(new Event('message'), { source, data: { type: UPMADE_WIDGET_PORT_MESSAGE, protocolVersion: 1, token }, ports: [other] });
    port.onmessage = ({ data }) => this.receive(data);
    this.port = port;
    window.dispatchEvent(event);
    return port;
  }

  async connect(): Promise<any> {
    const result = await this.request('ui/initialize', { protocolVersion: 1, sdkVersion: '0.0.0' });
    this.notify('ui/notifications/initialized', {});
    this.notify('upmade/ready', {});
    await settle();
    return result;
  }

  notify(method: string, params: unknown): void {
    this.port!.postMessage(JSON.stringify({ jsonrpc: '2.0', method, params }));
  }

  request(method: string, params: unknown, ...files: Blob[]): Promise<any> {
    const id = this._nextId++;
    const json = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    return new Promise((resolve, reject) => {
      this._open.set(id, { resolve, reject });
      this.port!.postMessage(files.length > 0 ? [json, ...files] : json);
    });
  }

  /** The params of everything the board sent with a method. */
  receivedAs(method: string): any[] {
    return this.received.filter(message => message.method === method).map(message => message.params);
  }

  private receiveWindowMessage(message: any): void {
    if (message.type !== UPMADE_WIDGET_CHECK_MESSAGE) {
      this.windowMessages.push(message);
    } else if (!this.isReplaced) {
      this.notify('upmade/loaded', { check: message.check });
    }
  }

  private receive(data: string | [string, ...Blob[]]): void {
    const [json, ...files] = Array.isArray(data) ? data : [data];
    const message = JSON.parse(json, (_key, value) => (typeof value?.$blob === 'number' ? files[value.$blob] : value));
    this.received.push(message);
    if (message.method === undefined) {
      const open = this._open.get(message.id);
      if (message.error) {
        open?.reject(message.error.data);
      } else {
        open?.resolve(message.result);
      }
    } else if (message.id !== undefined) {
      void this.reply(message);
    }
  }

  private async reply({ id, method, params }: { id: number; method: string; params: unknown }): Promise<void> {
    const files: Blob[] = [];
    const withFiles = (_key: string, value: unknown): unknown => (value instanceof Blob ? { $blob: files.push(value) - 1 } : value);
    let json: string;
    try {
      json = JSON.stringify({ jsonrpc: '2.0', id, result: await this.answer(method, params) }, withFiles);
    } catch (error) {
      json = JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: error.message } });
    }
    this.port!.postMessage(files.length > 0 ? [json, ...files] : json);
  }
}
