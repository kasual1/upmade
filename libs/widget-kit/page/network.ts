import type { ISyncProvider, ProviderFactory } from '@upmade/core';
import * as Y from 'yjs';

/** How long a change takes to the other board, in milliseconds. `Infinity` is offline. */
export type Delay = number;

/** Connects the boards of this page like a server would. */
export class Network {
  private _delay: Delay = 0;
  private readonly members = new Set<Member>();

  /** For the `providers` of a board's `syncConfig`. */
  readonly provider: ProviderFactory = {
    type: 'network',
    create: (documentName, document) => new Member(this, documentName, document),
  };

  get delay(): Delay {
    return this._delay;
  }

  /** Changes that are on their way arrive after the new delay. */
  set delay(delay: Delay) {
    this._delay = delay;
    this.members.forEach(member => member.schedule());
  }

  /** @internal */
  join(member: Member): void {
    for (const other of this.getOthers(member)) {
      member.receive(Y.encodeStateAsUpdate(other.document));
    }
    this.members.add(member);
  }

  /** @internal */
  leave(member: Member): void {
    this.members.delete(member);
  }

  /** @internal */
  send(from: Member, update: Uint8Array): void {
    this.getOthers(from).forEach(member => member.receive(update));
  }

  private getOthers(member: Member): Member[] {
    return [...this.members].filter(other => other !== member && other.room === member.room);
  }
}

/** One document of one board. */
class Member implements ISyncProvider {
  readonly type = 'network';
  readonly rawProvider = this;
  readonly synced: Promise<void>;
  /** Boards share what is in a workspace. What is open and how it looks is their own. */
  readonly room: string;

  private resolveSynced!: () => void;
  private readonly arriving: { update: Uint8Array | null; sentAt: number }[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly network: Network,
    documentName: string,
    readonly document: Y.Doc,
  ) {
    this.room = documentName.startsWith('upmade-workspace-') ? 'workspace' : documentName;
    this.synced = new Promise(resolve => (this.resolveSynced = resolve));
  }

  connect(): Promise<void> {
    this.network.join(this);
    this.document.on('update', this.send);
    this.receive(null);
    return this.synced;
  }

  disconnect(): void {
    this.network.leave(this);
    this.document.off('update', this.send);
    clearTimeout(this.timer);
    this.arriving.length = 0;
  }

  async reconnect(): Promise<void> {
    this.disconnect();
    await this.connect();
  }

  destroy(): void {
    this.disconnect();
  }

  /** `null` stands for the end of what was there before. */
  receive(update: Uint8Array | null): void {
    this.arriving.push({ update, sentAt: performance.now() });
    this.schedule();
  }

  schedule(): void {
    clearTimeout(this.timer);
    const next = this.arriving[0];
    if (!next || this.network.delay === Infinity) {
      return;
    }
    const wait = next.sentAt + this.network.delay - performance.now();
    this.timer = setTimeout(() => {
      this.arriving.shift();
      if (next.update) {
        Y.applyUpdate(this.document, next.update, this);
      } else {
        this.resolveSynced();
      }
      this.schedule();
    }, wait);
  }

  private readonly send = (update: Uint8Array, origin: unknown): void => {
    if (origin !== this) {
      this.network.send(this, update);
    }
  };
}
