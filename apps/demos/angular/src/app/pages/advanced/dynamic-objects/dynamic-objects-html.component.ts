import { ChangeDetectionStrategy, Component, OnDestroy, signal } from '@angular/core';

import {
  UpmadeDynamicObject,
  UpmadeDynamicObjectRendererRegistry,
  UpmadeEditor,
  UpmadeWorkspace,
} from '@upmade/angular-editor';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { angularThemeDark } from '../../../const/angular-theme-dark';

const HTML_CALCULATOR_RENDERER_KEY = 'angular-dynamic-object-html-calculator';

type HtmlCalculatorOperator = 'add' | 'subtract' | 'multiply' | 'divide';

interface HtmlCalculatorState {
  displayValue: string;
  storedValue: number | null;
  pendingOperator: HtmlCalculatorOperator | null;
  shouldReplaceDisplay: boolean;
}

interface HtmlCalculatorRendererContext {
  object: UpmadeDynamicObject;
  container: HTMLElement | null;
  data?: unknown;
}

interface HtmlCalculatorInstance {
  element: HTMLElement;
  destroy(): void;
  getState(): HtmlCalculatorState;
}

const DEFAULT_HTML_CALCULATOR_STATE: HtmlCalculatorState = {
  displayValue: '0',
  storedValue: null,
  pendingOperator: null,
  shouldReplaceDisplay: true,
};

const HTML_CALCULATOR_OPERATOR_LABELS: Record<HtmlCalculatorOperator, string> = {
  add: '+',
  subtract: '−',
  multiply: '×',
  divide: '÷',
};

function createHtmlCalculatorInitialState(): HtmlCalculatorState {
  return { ...DEFAULT_HTML_CALCULATOR_STATE };
}

function normalizeHtmlCalculatorState(data: unknown): HtmlCalculatorState {
  if (!data || typeof data !== 'object') {
    return createHtmlCalculatorInitialState();
  }

  const state = data as Partial<HtmlCalculatorState>;
  const displayValue = typeof state.displayValue === 'string' && Number.isFinite(Number(state.displayValue))
    ? state.displayValue
    : DEFAULT_HTML_CALCULATOR_STATE.displayValue;
  const storedValue = typeof state.storedValue === 'number' && Number.isFinite(state.storedValue)
    ? state.storedValue
    : DEFAULT_HTML_CALCULATOR_STATE.storedValue;
  const pendingOperator = state.pendingOperator && state.pendingOperator in HTML_CALCULATOR_OPERATOR_LABELS
    ? state.pendingOperator
    : DEFAULT_HTML_CALCULATOR_STATE.pendingOperator;

  return {
    displayValue,
    storedValue,
    pendingOperator,
    shouldReplaceDisplay: typeof state.shouldReplaceDisplay === 'boolean'
      ? state.shouldReplaceDisplay
      : DEFAULT_HTML_CALCULATOR_STATE.shouldReplaceDisplay,
  };
}

function createHtmlCalculatorElement(initialState: HtmlCalculatorState): HtmlCalculatorInstance {
  const root = document.createElement('div');
  root.className = 'html-calculator-root';

  const styles = document.createElement('style');
  styles.textContent = `
    .html-calculator-root { display: block; height: 100%; min-height: 0; box-sizing: border-box; container-type: size; }
    .html-calculator-card { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 48px) minmax(0, 1fr); gap: clamp(4px, 3cqh, 10px); height: 100%; min-height: 0; padding: clamp(6px, 4cqh, 13px); border: 3px solid #0a0a0a; border-radius: 22px; box-sizing: border-box; overflow: hidden; background: linear-gradient(#ffffff, #f1f1ee); color: #0a0a0a; font-family: Inter, system-ui, sans-serif; }
    .html-calculator-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 0; padding: 0 4px; }
    .html-calculator-heading { margin: 0; font-size: clamp(12px, 5cqh, 16px); font-weight: 800; line-height: 1.2; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .html-calculator-pending { display: grid; flex: none; place-items: center; min-width: 36px; height: clamp(18px, 9cqh, 30px); padding: 0 8px; border: 2.5px solid #0a0a0a; border-radius: 11px; box-sizing: border-box; background: linear-gradient(#ff8bc5, #ff6ab5 65%); font-size: clamp(12px, 5cqh, 17px); font-weight: 800; line-height: 1; }
    .html-calculator-pending:empty { visibility: hidden; }
    .html-calculator-display { display: block; align-content: center; min-width: 0; min-height: 0; padding: 0 16px; border: 3px solid #0a0a0a; border-radius: 18px; box-sizing: border-box; background: linear-gradient(#e9f5ff, #cdebff); font-size: clamp(14px, 8cqh, 26px); font-weight: 800; line-height: 1.2; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .html-calculator-keypad { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); gap: clamp(3px, 2cqh, 7px); min-height: 0; }
    .html-calculator-button { min-width: 0; min-height: 0; padding: 0; border: 2.5px solid #0a0a0a; border-radius: 13px; box-sizing: border-box; background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: #0a0a0a; cursor: var(--upmade-global-pointer-cursor, pointer); font-family: inherit; font-size: clamp(11px, 5cqh, 16px); font-weight: 700; line-height: 1; transform-origin: 50% 100%; transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1), box-shadow 0.2s; }
    .html-calculator-button:hover { transform: translateY(-1px); }
    .html-calculator-button:focus-visible { outline: 2.5px solid #4a7dff; outline-offset: 1px; }
    .html-calculator-button:active { transform: scale(1.04, 0.9); box-shadow: inset 0 -1px 0 rgba(10, 10, 10, 0.08); transition-duration: 0.06s; }
    .html-calculator-button--accent { background: linear-gradient(#ff8bc5, #ff6ab5 65%); }
    .html-calculator-button--equals { grid-row: span 2; font-size: 20px; }
    .html-calculator-button--zero { grid-column: span 2; }
    @media (prefers-reduced-motion: reduce) { .html-calculator-button { transition: none; } }
  `;

  const card = document.createElement('section');
  card.className = 'html-calculator-card';
  card.setAttribute('aria-label', 'HTML calculator');

  const header = document.createElement('div');
  header.className = 'html-calculator-header';

  const heading = document.createElement('h3');
  heading.className = 'html-calculator-heading';
  heading.textContent = 'HTML Calculator';

  const operatorLabel = document.createElement('span');
  operatorLabel.className = 'html-calculator-pending';

  header.appendChild(heading);
  header.appendChild(operatorLabel);

  const display = document.createElement('output');
  display.className = 'html-calculator-display';
  display.setAttribute('aria-live', 'polite');

  const keypad = document.createElement('div');
  keypad.className = 'html-calculator-keypad';

  let displayValue = initialState.displayValue;
  let storedValue = initialState.storedValue;
  let pendingOperator = initialState.pendingOperator;
  let shouldReplaceDisplay = initialState.shouldReplaceDisplay;
  const cleanupCallbacks: Array<() => void> = [];

  const render = () => {
    display.textContent = displayValue;
    operatorLabel.textContent = pendingOperator ? HTML_CALCULATOR_OPERATOR_LABELS[pendingOperator] : '';
  };

  const parseDisplayValue = () => {
    const value = Number(displayValue);
    return Number.isFinite(value) ? value : 0;
  };

  const formatNumber = (value: number) => Number.isInteger(value)
    ? String(value)
    : value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');

  const runOperation = (leftValue: number, rightValue: number, operator: HtmlCalculatorOperator) => {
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
  };

  const appendDigit = (digit: string) => {
    if (shouldReplaceDisplay) {
      displayValue = digit;
      shouldReplaceDisplay = false;
      render();
      return;
    }

    displayValue = displayValue === '0' ? digit : `${displayValue}${digit}`;
    render();
  };

  const appendDecimal = () => {
    if (shouldReplaceDisplay) {
      displayValue = '0.';
      shouldReplaceDisplay = false;
      render();
      return;
    }

    if (!displayValue.includes('.')) {
      displayValue = `${displayValue}.`;
      render();
    }
  };

  const chooseOperator = (operator: HtmlCalculatorOperator) => {
    const currentValue = parseDisplayValue();

    storedValue = pendingOperator && storedValue !== null
      ? runOperation(storedValue, currentValue, pendingOperator)
      : currentValue;
    pendingOperator = operator;
    shouldReplaceDisplay = true;
    render();
  };

  const calculate = () => {
    if (storedValue === null || !pendingOperator) {
      return;
    }

    displayValue = formatNumber(runOperation(storedValue, parseDisplayValue(), pendingOperator));
    storedValue = null;
    pendingOperator = null;
    shouldReplaceDisplay = true;
    render();
  };

  const clear = () => {
    const nextState = createHtmlCalculatorInitialState();
    displayValue = nextState.displayValue;
    storedValue = nextState.storedValue;
    pendingOperator = nextState.pendingOperator;
    shouldReplaceDisplay = nextState.shouldReplaceDisplay;
    render();
  };

  const appendButton = (label: string, onClick: () => void, modifierClass?: string, name?: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = ['html-calculator-button', modifierClass].filter(Boolean).join(' ');
    if (name) {
      button.setAttribute('aria-label', name);
    }
    button.addEventListener('click', onClick);
    cleanupCallbacks.push(() => button.removeEventListener('click', onClick));
    keypad.appendChild(button);
  };

  appendButton('C', clear, 'html-calculator-button--accent', 'Clear');
  appendButton('÷', () => chooseOperator('divide'), 'html-calculator-button--accent', 'Divide');
  appendButton('×', () => chooseOperator('multiply'), 'html-calculator-button--accent', 'Multiply');
  appendButton('−', () => chooseOperator('subtract'), 'html-calculator-button--accent', 'Subtract');

  appendButton('7', () => appendDigit('7'));
  appendButton('8', () => appendDigit('8'));
  appendButton('9', () => appendDigit('9'));
  appendButton('+', () => chooseOperator('add'), 'html-calculator-button--accent', 'Add');

  appendButton('4', () => appendDigit('4'));
  appendButton('5', () => appendDigit('5'));
  appendButton('6', () => appendDigit('6'));
  appendButton('=', calculate, 'html-calculator-button--accent html-calculator-button--equals', 'Equals');

  appendButton('1', () => appendDigit('1'));
  appendButton('2', () => appendDigit('2'));
  appendButton('3', () => appendDigit('3'));

  appendButton('0', () => appendDigit('0'), 'html-calculator-button--zero');
  appendButton('.', appendDecimal, undefined, 'Decimal point');

  render();

  card.appendChild(header);
  card.appendChild(display);
  card.appendChild(keypad);
  root.appendChild(styles);
  root.appendChild(card);

  return {
    element: root,
    destroy: () => {
      cleanupCallbacks.forEach((cleanup) => cleanup());
    },
    getState: () => ({
      displayValue,
      storedValue,
      pendingOperator,
      shouldReplaceDisplay,
    }),
  };
}

@Component({
  selector: 'app-dynamic-objects-html',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="dynamic-objects-html"
      [theme]="'light'"
      [themes]="themes"
      [isPanningEnabled]="false"
      [isZoomingEnabled]="false"
      [isMoreMenuVisible]="false"
      [isWorkspaceManagerVisible]="false"
      [workspaces]="workspaces()"
    ></upmade-editor>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; height: 100%; }
    .toolbar-note { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #f5f5f5; border-bottom: 1px solid #ebebeb; font: 13px Roboto, sans-serif; }
    .toolbar-note strong { color: #ff6ab5; }
    .toolbar-note span { color: #555; }
    upmade-editor { flex: 1; min-height: 0; }
  `],
})
export class DynamicObjectsHtmlComponent implements OnDestroy {
  private readonly mountedCalculators = new Map<string, HtmlCalculatorInstance>();

  themes = [angularThemeLight, angularThemeDark];
  workspaces = signal([
    new UpmadeWorkspace({ objects: [this.createInitialDynamicObject()] }),
  ]);

  constructor() {
    const renderer = {
      onMount: ({ object, container, data }: HtmlCalculatorRendererContext) => {
        if (!container) {
          return;
        }

        container.style.overflow = 'visible';
        this.destroyMountedCalculator(object.id, container);

        const instance = createHtmlCalculatorElement(normalizeHtmlCalculatorState(data));
        this.mountedCalculators.set(object.id, instance);

        container.innerHTML = '';
        container.appendChild(instance.element);
      },
      onSerialize: ({ object, data }: HtmlCalculatorRendererContext) => {
        return this.mountedCalculators.get(object.id)?.getState() ?? normalizeHtmlCalculatorState(data);
      },
      onUnmount: ({ object, container, data }: HtmlCalculatorRendererContext) => {
        const nextState = this.mountedCalculators.get(object.id)?.getState() ?? normalizeHtmlCalculatorState(data);
        this.destroyMountedCalculator(object.id, container);

        return nextState;
      },
    };

    UpmadeDynamicObjectRendererRegistry.register(HTML_CALCULATOR_RENDERER_KEY, renderer);
  }

  private createInitialDynamicObject(): UpmadeDynamicObject {
    const placeholder = document.createElement('div');
    placeholder.textContent = 'Loading Calculator...';

    const dynamicObject = new UpmadeDynamicObject({
      element: placeholder,
      rendererKey: HTML_CALCULATOR_RENDERER_KEY,
      rendererData: createHtmlCalculatorInitialState(),
      translateX: -130,
      translateY: -190,
      width: 260,
      height: 320,
      borderRadius: 22,
      boxShadow: 'none',
    });

    dynamicObject.isRotatable = false;

    return dynamicObject;
  }

  private destroyMountedCalculator(objectId: string, container: HTMLElement | null): void {
    const instance = this.mountedCalculators.get(objectId);

    if (instance) {
      instance.destroy();
      this.mountedCalculators.delete(objectId);
    }

    if (container) {
      container.innerHTML = '';
    }
  }

  ngOnDestroy(): void {
    this.mountedCalculators.forEach((instance) => {
      instance.destroy();
    });
    this.mountedCalculators.clear();

    UpmadeDynamicObjectRendererRegistry.unregister(HTML_CALCULATOR_RENDERER_KEY);
  }
}
