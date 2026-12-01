import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_STEPS_PER_HOUR = 300;

/**
 * Limits how many model steps each user may take per hour, so one user can't use up the shared (free-tier) Gemini
 * quota. One prompt takes one step per model turn, up to the session's `maxSteps` (25 by default). In memory only:
 * it resets when the API restarts and is per API instance. `CHAT_STEPS_PER_HOUR=0` turns it off.
 */
@Injectable()
export class ChatRateLimiter {
  private readonly limit: number;
  private readonly steps = new Map<string, number[]>();

  constructor(config: ConfigService) {
    const raw = config.get<string>('CHAT_STEPS_PER_HOUR')?.trim();
    const value = raw ? Number(raw) : NaN;
    this.limit =
      Number.isInteger(value) && value >= 0 ? value : DEFAULT_STEPS_PER_HOUR;
  }

  /** Counts a step for the user. Returns `undefined` when allowed, else the seconds until the next one is. */
  take(userId: string, now = Date.now()): number | undefined {
    if (this.limit === 0) {
      return undefined;
    }
    const recent = (this.steps.get(userId) ?? []).filter(
      (time) => time > now - WINDOW_MS,
    );
    if (recent.length >= this.limit) {
      this.steps.set(userId, recent);
      return Math.max(1, Math.ceil((recent[0] + WINDOW_MS - now) / 1000));
    }
    recent.push(now);
    this.steps.set(userId, recent);
    return undefined;
  }
}
