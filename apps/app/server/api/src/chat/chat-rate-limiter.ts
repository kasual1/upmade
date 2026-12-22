import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_STEPS_PER_HOUR = 300;
const DEFAULT_GUEST_STEPS_PER_HOUR = 100;

/** Who takes a step: a signed-in user (by ID) or a guest (by IP address). */
export type ChatCaller =
  | { kind: 'user'; id: string }
  | { kind: 'guest'; ip: string };

/**
 * Limits how many model steps each caller may take per hour, so no one can run up the bill or use up the rate limits
 * of the shared Claude API key: `CHAT_STEPS_PER_HOUR` per signed-in user, `CHAT_GUEST_STEPS_PER_HOUR` per guest IP
 * address. One prompt takes one step per model turn, up to the session's `maxSteps` (25 by default). `0` turns a
 * limit off. In memory only: it resets when the API restarts and is per API instance.
 */
@Injectable()
export class ChatRateLimiter {
  private readonly userLimit: number;
  private readonly guestLimit: number;
  private readonly steps = new Map<string, number[]>();
  private lastSweep = 0;

  constructor(config: ConfigService) {
    this.userLimit = readLimit(
      config.get<string>('CHAT_STEPS_PER_HOUR'),
      DEFAULT_STEPS_PER_HOUR,
    );
    this.guestLimit = readLimit(
      config.get<string>('CHAT_GUEST_STEPS_PER_HOUR'),
      DEFAULT_GUEST_STEPS_PER_HOUR,
    );
  }

  /** Counts a step for the caller. Returns `undefined` when allowed, else the seconds until the next one is. */
  take(caller: ChatCaller, now = Date.now()): number | undefined {
    const limit = caller.kind === 'user' ? this.userLimit : this.guestLimit;
    if (limit === 0) {
      return undefined;
    }
    this.sweep(now);
    const key =
      caller.kind === 'user' ? `user:${caller.id}` : `ip:${caller.ip}`;
    const recent = (this.steps.get(key) ?? []).filter(
      (time) => time > now - WINDOW_MS,
    );
    if (recent.length >= limit) {
      this.steps.set(key, recent);
      return Math.max(1, Math.ceil((recent[0] + WINDOW_MS - now) / 1000));
    }
    recent.push(now);
    this.steps.set(key, recent);
    return undefined;
  }

  /** Forgets callers without steps in the window, so guest IPs don't pile up. At most once per window. */
  private sweep(now: number): void {
    if (now - this.lastSweep < WINDOW_MS) {
      return;
    }
    this.lastSweep = now;
    for (const [key, times] of this.steps) {
      if (!times.some((time) => time > now - WINDOW_MS)) {
        this.steps.delete(key);
      }
    }
  }
}

function readLimit(raw: string | undefined, fallback: number): number {
  const value = raw?.trim() ? Number(raw) : NaN;
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}
