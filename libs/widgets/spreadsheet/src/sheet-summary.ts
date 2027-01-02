import type { UpmadeWidgetActionContext, UpmadeWidgetClient } from '@upmade/widget/client';
import type { Actions } from './actions';
import { summarize } from './summary';
import type { SpreadsheetData, SpreadsheetTypes } from './types';

/** How long the person pauses before the summary follows, in milliseconds. */
const DELAY = 500;

/** Keeps the summary for agents up to date: at once for actions and changes from outside, after a pause for what the person types. */
export class SheetSummary {
  private readonly getWidget: () => UpmadeWidgetClient<SpreadsheetTypes>;
  private timer?: ReturnType<typeof setTimeout>;
  private described?: SpreadsheetData;

  constructor(getWidget: () => UpmadeWidgetClient<SpreadsheetTypes>) {
    this.getWidget = getWidget;
  }

  public connect(): void {
    this.getWidget().data.subscribe(({ origin }) => (origin === 'self' ? this.sendLater() : this.send()));
    this.send();
  }

  /** Sends the summary before an action answers, because an agent may read it right after that. */
  public follow(actions: Actions): Actions {
    const followed = Object.entries(actions).map(([name, run]) => [
      name,
      async (input: never, context: UpmadeWidgetActionContext<SpreadsheetData>) => {
        const result = await run(input, context);
        this.send(context.data.get());
        // The board can still refuse the changes.
        this.sendLater();
        return result;
      },
    ]);
    return Object.fromEntries(followed) as Actions;
  }

  private send(data = this.getWidget().data.get()): void {
    clearTimeout(this.timer);
    if (data === this.described) return;
    this.described = data;
    this.getWidget().setSummary(summarize(data));
  }

  private sendLater(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.send(), DELAY);
  }
}
