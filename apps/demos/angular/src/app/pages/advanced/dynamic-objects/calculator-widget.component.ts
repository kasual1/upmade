import { ChangeDetectionStrategy, Component, ViewEncapsulation, signal } from '@angular/core';

type CalculatorOperator = 'add' | 'subtract' | 'multiply' | 'divide';

export interface CalculatorWidgetState {
  displayValue: string;
  storedValue: number | null;
  pendingOperator: CalculatorOperator | null;
  shouldReplaceDisplay: boolean;
}

const DEFAULT_CALCULATOR_STATE: CalculatorWidgetState = {
  displayValue: '0',
  storedValue: null,
  pendingOperator: null,
  shouldReplaceDisplay: true,
};

const OPERATOR_LABELS: Record<CalculatorOperator, string> = {
  add: '+',
  subtract: '−',
  multiply: '×',
  divide: '÷',
};

export function createCalculatorWidgetInitialState(): CalculatorWidgetState {
  return { ...DEFAULT_CALCULATOR_STATE };
}

@Component({
  selector: 'app-calculator-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.ShadowDom,
  template: `
    <section class="calculator-card" aria-label="Angular calculator">
      <div class="header">
        <h3>Angular Calculator</h3>
        <span class="pending">{{ pendingLabel() }}</span>
      </div>

      <output class="display" aria-live="polite">{{ displayValue() }}</output>

      <div class="keypad">
        <button type="button" class="accent" aria-label="Clear" (click)="clear()">C</button>
        <button type="button" class="accent" aria-label="Divide" (click)="chooseOperator('divide')">÷</button>
        <button type="button" class="accent" aria-label="Multiply" (click)="chooseOperator('multiply')">×</button>
        <button type="button" class="accent" aria-label="Subtract" (click)="chooseOperator('subtract')">−</button>

        <button type="button" (click)="appendDigit('7')">7</button>
        <button type="button" (click)="appendDigit('8')">8</button>
        <button type="button" (click)="appendDigit('9')">9</button>
        <button type="button" class="accent" aria-label="Add" (click)="chooseOperator('add')">+</button>

        <button type="button" (click)="appendDigit('4')">4</button>
        <button type="button" (click)="appendDigit('5')">5</button>
        <button type="button" (click)="appendDigit('6')">6</button>
        <button type="button" class="accent equals" aria-label="Equals" (click)="calculate()">=</button>

        <button type="button" (click)="appendDigit('1')">1</button>
        <button type="button" (click)="appendDigit('2')">2</button>
        <button type="button" (click)="appendDigit('3')">3</button>

        <button type="button" class="zero" (click)="appendDigit('0')">0</button>
        <button type="button" aria-label="Decimal point" (click)="appendDecimal()">.</button>
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; height: 100%; min-height: 0; box-sizing: border-box; container-type: size; }
    .calculator-card { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 48px) minmax(0, 1fr); gap: clamp(4px, 3cqh, 10px); height: 100%; min-height: 0; padding: clamp(6px, 4cqh, 13px); border: 3px solid #0a0a0a; border-radius: 22px; box-sizing: border-box; overflow: hidden; background: linear-gradient(#ffffff, #f1f1ee); color: #0a0a0a; font-family: Inter, system-ui, sans-serif; }
    .header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 0; padding: 0 4px; }
    h3 { margin: 0; font-size: clamp(12px, 5cqh, 16px); font-weight: 800; line-height: 1.2; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pending { display: grid; flex: none; place-items: center; min-width: 36px; height: clamp(18px, 9cqh, 30px); padding: 0 8px; border: 2.5px solid #0a0a0a; border-radius: 11px; box-sizing: border-box; background: linear-gradient(#ff8bc5, #ff6ab5 65%); font-size: clamp(12px, 5cqh, 17px); font-weight: 800; line-height: 1; }
    .pending:empty { visibility: hidden; }
    .display { display: block; align-content: center; min-width: 0; min-height: 0; padding: 0 16px; border: 3px solid #0a0a0a; border-radius: 18px; box-sizing: border-box; background: linear-gradient(#e9f5ff, #cdebff); font-size: clamp(14px, 8cqh, 26px); font-weight: 800; line-height: 1.2; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .keypad { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); gap: clamp(3px, 2cqh, 7px); min-height: 0; }
    button { min-width: 0; min-height: 0; padding: 0; border: 2.5px solid #0a0a0a; border-radius: 13px; box-sizing: border-box; background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: #0a0a0a; cursor: var(--upmade-global-pointer-cursor, pointer); font-family: inherit; font-size: clamp(11px, 5cqh, 16px); font-weight: 700; line-height: 1; transform-origin: 50% 100%; transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1), box-shadow 0.2s; }
    button:hover { transform: translateY(-1px); }
    button:focus-visible { outline: 2.5px solid #4a7dff; outline-offset: 1px; }
    button:active { transform: scale(1.04, 0.9); box-shadow: inset 0 -1px 0 rgba(10, 10, 10, 0.08); transition-duration: 0.06s; }
    .accent { background: linear-gradient(#ff8bc5, #ff6ab5 65%); }
    .equals { grid-row: span 2; font-size: 20px; }
    .zero { grid-column: span 2; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  `],
})
export class CalculatorWidgetComponent {
  protected readonly displayValue = signal(DEFAULT_CALCULATOR_STATE.displayValue);
  protected readonly pendingOperator = signal<CalculatorOperator | null>(DEFAULT_CALCULATOR_STATE.pendingOperator);
  private readonly storedValue = signal<number | null>(DEFAULT_CALCULATOR_STATE.storedValue);
  private readonly shouldReplaceDisplay = signal(DEFAULT_CALCULATOR_STATE.shouldReplaceDisplay);

  initializeFromState(state?: Partial<CalculatorWidgetState>): void {
    const nextState = this.normalizeState(state);

    this.displayValue.set(nextState.displayValue);
    this.storedValue.set(nextState.storedValue);
    this.pendingOperator.set(nextState.pendingOperator);
    this.shouldReplaceDisplay.set(nextState.shouldReplaceDisplay);
  }

  exportState(): CalculatorWidgetState {
    return {
      displayValue: this.displayValue(),
      storedValue: this.storedValue(),
      pendingOperator: this.pendingOperator(),
      shouldReplaceDisplay: this.shouldReplaceDisplay(),
    };
  }

  protected appendDigit(digit: string): void {
    if (this.shouldReplaceDisplay()) {
      this.displayValue.set(digit);
      this.shouldReplaceDisplay.set(false);
      return;
    }

    this.displayValue.update((value) => (value === '0' ? digit : `${value}${digit}`));
  }

  protected appendDecimal(): void {
    if (this.shouldReplaceDisplay()) {
      this.displayValue.set('0.');
      this.shouldReplaceDisplay.set(false);
      return;
    }

    this.displayValue.update((value) => value.includes('.') ? value : `${value}.`);
  }

  protected chooseOperator(operator: CalculatorOperator): void {
    const currentValue = this.parseDisplayValue();
    const previousValue = this.storedValue();
    const previousOperator = this.pendingOperator();

    this.storedValue.set(previousOperator && previousValue !== null ? this.runOperation(previousValue, currentValue, previousOperator) : currentValue);
    this.pendingOperator.set(operator);
    this.shouldReplaceDisplay.set(true);
  }

  protected calculate(): void {
    const previousValue = this.storedValue();
    const operator = this.pendingOperator();

    if (previousValue === null || !operator) {
      return;
    }

    const result = this.runOperation(previousValue, this.parseDisplayValue(), operator);

    this.displayValue.set(this.formatNumber(result));
    this.storedValue.set(null);
    this.pendingOperator.set(null);
    this.shouldReplaceDisplay.set(true);
  }

  protected clear(): void {
    this.initializeFromState(createCalculatorWidgetInitialState());
  }

  protected pendingLabel(): string {
    const operator = this.pendingOperator();
    return operator ? OPERATOR_LABELS[operator] : '';
  }

  private normalizeState(state?: Partial<CalculatorWidgetState>): CalculatorWidgetState {
    const displayValue = typeof state?.displayValue === 'string' && Number.isFinite(Number(state.displayValue))
      ? state.displayValue
      : DEFAULT_CALCULATOR_STATE.displayValue;
    const storedValue = typeof state?.storedValue === 'number' && Number.isFinite(state.storedValue)
      ? state.storedValue
      : DEFAULT_CALCULATOR_STATE.storedValue;
    const pendingOperator = state?.pendingOperator && state.pendingOperator in OPERATOR_LABELS
      ? state.pendingOperator
      : DEFAULT_CALCULATOR_STATE.pendingOperator;

    return {
      displayValue,
      storedValue,
      pendingOperator,
      shouldReplaceDisplay: typeof state?.shouldReplaceDisplay === 'boolean'
        ? state.shouldReplaceDisplay
        : DEFAULT_CALCULATOR_STATE.shouldReplaceDisplay,
    };
  }

  private parseDisplayValue(): number {
    const value = Number(this.displayValue());
    return Number.isFinite(value) ? value : 0;
  }

  private runOperation(leftValue: number, rightValue: number, operator: CalculatorOperator): number {
    switch (operator) {
      case 'add':
        return leftValue + rightValue;
      case 'subtract':
        return leftValue - rightValue;
      case 'multiply':
        return leftValue * rightValue;
      case 'divide':
        return rightValue === 0 ? 0 : leftValue / rightValue;
    }
  }

  private formatNumber(value: number): string {
    return Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }
}