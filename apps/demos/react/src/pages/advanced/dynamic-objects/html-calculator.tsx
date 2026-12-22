import { UpmadeDynamicObject } from "@upmade/react-editor";

export const HTML_CALCULATOR_RENDERER_KEY = "react-dynamic-object-html-calculator";

export type CalculatorOperator = "add" | "subtract" | "multiply" | "divide";

export type CalculatorState = {
  displayValue: string;
  storedValue: number | null;
  pendingOperator: CalculatorOperator | null;
  shouldReplaceDisplay: boolean;
};

export type HtmlCalculatorInstance = {
  element: HTMLElement;
  destroy(): void;
  getState(): CalculatorState;
};

const DEFAULT_STATE: CalculatorState = {
  displayValue: "0",
  storedValue: null,
  pendingOperator: null,
  shouldReplaceDisplay: true,
};

export const operatorLabels: Record<CalculatorOperator, string> = {
  add: "+",
  subtract: "−",
  multiply: "×",
  divide: "÷",
};

export function createCalculatorInitialState(): CalculatorState {
  return { ...DEFAULT_STATE };
}

export function normalizeCalculatorState(data: unknown): CalculatorState {
  if (!data || typeof data !== "object") {
    return createCalculatorInitialState();
  }

  const state = data as Partial<CalculatorState>;
  return {
    displayValue: typeof state.displayValue === "string" && Number.isFinite(Number(state.displayValue)) ? state.displayValue : "0",
    storedValue: typeof state.storedValue === "number" && Number.isFinite(state.storedValue) ? state.storedValue : null,
    pendingOperator: state.pendingOperator && state.pendingOperator in operatorLabels ? state.pendingOperator : null,
    shouldReplaceDisplay: typeof state.shouldReplaceDisplay === "boolean" ? state.shouldReplaceDisplay : true,
  };
}

function runOperation(left: number, right: number, operator: CalculatorOperator): number {
  if (operator === "add") return left + right;
  if (operator === "subtract") return left - right;
  if (operator === "multiply") return left * right;
  return right === 0 ? 0 : left / right;
}

export const CALCULATOR_CSS = `
  .calculator-root { display: block; height: 100%; min-height: 0; box-sizing: border-box; container-type: size; }
  .calculator-card { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 48px) minmax(0, 1fr); gap: clamp(4px, 3cqh, 10px); height: 100%; min-height: 0; padding: clamp(6px, 4cqh, 13px); border: 3px solid #0a0a0a; border-radius: 22px; box-sizing: border-box; overflow: hidden; background: linear-gradient(#ffffff, #f1f1ee); color: #0a0a0a; font-family: Inter, system-ui, sans-serif; }
  .calculator-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 0; padding: 0 4px; }
  .calculator-heading { margin: 0; font-size: clamp(12px, 5cqh, 16px); font-weight: 800; line-height: 1.2; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .calculator-pending { display: grid; flex: none; place-items: center; min-width: 36px; height: clamp(18px, 9cqh, 30px); padding: 0 8px; border: 2.5px solid #0a0a0a; border-radius: 11px; box-sizing: border-box; background: linear-gradient(#8fd0ff, #6fc3ff 65%); font-size: clamp(12px, 5cqh, 17px); font-weight: 800; line-height: 1; }
  .calculator-pending:empty { visibility: hidden; }
  .calculator-display { display: block; align-content: center; min-width: 0; min-height: 0; padding: 0 16px; border: 3px solid #0a0a0a; border-radius: 18px; box-sizing: border-box; background: linear-gradient(#e9f5ff, #cdebff); font-size: clamp(14px, 8cqh, 26px); font-weight: 800; line-height: 1.2; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .calculator-keypad { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); gap: clamp(3px, 2cqh, 7px); min-height: 0; }
  .calculator-button { min-width: 0; min-height: 0; padding: 0; border: 2.5px solid #0a0a0a; border-radius: 13px; box-sizing: border-box; background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: #0a0a0a; cursor: var(--upmade-global-pointer-cursor, pointer); font-family: inherit; font-size: clamp(11px, 5cqh, 16px); font-weight: 700; line-height: 1; transform-origin: 50% 100%; transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1), box-shadow 0.2s; }
  .calculator-button:hover { transform: translateY(-1px); }
  .calculator-button:focus-visible { outline: 2.5px solid #4a7dff; outline-offset: 1px; }
  .calculator-button:active { transform: scale(1.04, 0.9); box-shadow: inset 0 -1px 0 rgba(10, 10, 10, 0.08); transition-duration: 0.06s; }
  .calculator-button--accent { background: linear-gradient(#8fd0ff, #6fc3ff 65%); }
  .calculator-button--equals { grid-row: span 2; font-size: 20px; }
  .calculator-button--zero { grid-column: span 2; }
  @media (prefers-reduced-motion: reduce) { .calculator-button { transition: none; } }
`;

export function createHtmlCalculator(initialState: CalculatorState): HtmlCalculatorInstance {
  const root = document.createElement("div");
  root.className = "calculator-root";
  const styles = document.createElement("style");
  styles.textContent = CALCULATOR_CSS;
  const card = document.createElement("section");
  card.className = "calculator-card";
  card.setAttribute("aria-label", "HTML calculator");

  const header = document.createElement("header");
  header.className = "calculator-header";
  const heading = document.createElement("h3");
  heading.textContent = "HTML Calculator";
  heading.className = "calculator-heading";
  const operatorLabel = document.createElement("span");
  operatorLabel.className = "calculator-pending";
  header.append(heading, operatorLabel);

  const display = document.createElement("output");
  display.setAttribute("aria-live", "polite");
  display.className = "calculator-display";

  const keypad = document.createElement("div");
  keypad.className = "calculator-keypad";

  let state = { ...initialState };
  const cleanup: Array<() => void> = [];
  const render = () => {
    display.textContent = state.displayValue;
    operatorLabel.textContent = state.pendingOperator ? operatorLabels[state.pendingOperator] : "";
  };
  const currentValue = () => Number.isFinite(Number(state.displayValue)) ? Number(state.displayValue) : 0;
  const formatNumber = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  const appendDigit = (digit: string) => {
    state.displayValue = state.shouldReplaceDisplay ? digit : state.displayValue === "0" ? digit : `${state.displayValue}${digit}`;
    state.shouldReplaceDisplay = false;
    render();
  };
  const appendDecimal = () => {
    if (state.shouldReplaceDisplay) {
      state.displayValue = "0.";
      state.shouldReplaceDisplay = false;
    } else if (!state.displayValue.includes(".")) {
      state.displayValue += ".";
    }
    render();
  };
  const chooseOperator = (operator: CalculatorOperator) => {
    state.storedValue = state.pendingOperator && state.storedValue !== null ? runOperation(state.storedValue, currentValue(), state.pendingOperator) : currentValue();
    state.pendingOperator = operator;
    state.shouldReplaceDisplay = true;
    render();
  };
  const calculate = () => {
    if (state.storedValue === null || !state.pendingOperator) return;
    state.displayValue = formatNumber(runOperation(state.storedValue, currentValue(), state.pendingOperator));
    state.storedValue = null;
    state.pendingOperator = null;
    state.shouldReplaceDisplay = true;
    render();
  };
  const clear = () => {
    state = createCalculatorInitialState();
    render();
  };
  const addButton = (label: string, onClick: () => void, modifiers: string[] = [], name?: string) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = ["calculator-button", ...modifiers.map((modifier) => `calculator-button--${modifier}`)].join(" ");
    if (name) button.setAttribute("aria-label", name);
    button.addEventListener("click", onClick);
    cleanup.push(() => button.removeEventListener("click", onClick));
    keypad.appendChild(button);
  };

  addButton("C", clear, ["accent"], "Clear");
  addButton("÷", () => chooseOperator("divide"), ["accent"], "Divide");
  addButton("×", () => chooseOperator("multiply"), ["accent"], "Multiply");
  addButton("−", () => chooseOperator("subtract"), ["accent"], "Subtract");
  ["7", "8", "9"].forEach((digit) => addButton(digit, () => appendDigit(digit)));
  addButton("+", () => chooseOperator("add"), ["accent"], "Add");
  ["4", "5", "6"].forEach((digit) => addButton(digit, () => appendDigit(digit)));
  addButton("=", calculate, ["accent", "equals"], "Equals");
  ["1", "2", "3"].forEach((digit) => addButton(digit, () => appendDigit(digit)));
  addButton("0", () => appendDigit("0"), ["zero"]);
  addButton(".", appendDecimal, [], "Decimal point");

  render();
  card.append(header, display, keypad);
  root.append(styles, card);
  return { element: root, destroy: () => cleanup.forEach((callback) => callback()), getState: () => ({ ...state }) };
}

export function createHtmlCalculatorObject(): UpmadeDynamicObject {
  const placeholder = document.createElement("div");
  placeholder.textContent = "Loading Calculator...";
  const object = new UpmadeDynamicObject({
    element: placeholder,
    rendererKey: HTML_CALCULATOR_RENDERER_KEY,
    rendererData: createCalculatorInitialState(),
    translateX: -130,
    translateY: -190,
    width: 260,
    height: 320,
    borderRadius: 22,
    boxShadow: "none",
  });
  object.isRotatable = false;
  return object;
}