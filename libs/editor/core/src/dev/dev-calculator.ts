// TEMP: dev-only (see dev-chat.ts). A simple calculator iframe widget placed on the dev page's workspace at startup,
// so there is a widget on screen to work with right away. Skip it with ?widget=0. Delete with the rest of src/dev/.
import { UpmadeIframeObject } from '@upmade/core';

const CALCULATOR_TITLE = 'Simple calculator';

const CALCULATOR_HTML = `
  <main class="calculator-card">
    <div class="header"><h2>Simple Calculator</h2><span id="mode-label" class="mode-label"></span></div>
    <output id="display" class="display" aria-live="polite">0</output>
    <div class="keypad">
      <button class="muted" type="button" data-action="clear">C</button>
      <button class="operator" type="button" data-operator="divide">/</button>
      <button class="operator" type="button" data-operator="multiply">x</button>
      <button class="operator" type="button" data-operator="subtract">-</button>
      <button type="button" data-digit="7">7</button><button type="button" data-digit="8">8</button><button type="button" data-digit="9">9</button><button class="operator" type="button" data-operator="add">+</button>
      <button type="button" data-digit="4">4</button><button type="button" data-digit="5">5</button><button type="button" data-digit="6">6</button><button class="equals" type="button" data-action="equals">=</button>
      <button type="button" data-digit="1">1</button><button type="button" data-digit="2">2</button><button type="button" data-digit="3">3</button>
      <button class="zero" type="button" data-digit="0">0</button><button type="button" data-action="decimal">.</button>
    </div>
  </main>
`;

const CALCULATOR_CSS = `
  :root { color: #202124; background: transparent; }
  body { display: flex; margin: 0; padding: 0; box-sizing: border-box; font-family: Roboto, sans-serif; }
  .calculator-card { display: grid; grid-template-rows: auto 46px minmax(0, 1fr); gap: 10px; width: 100%; height: 100%; min-height: 0; padding: 14px; border: 1px solid #e5e7eb; border-radius: 12px; box-sizing: border-box; overflow: hidden; background: #ffffff; }
  .header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h2 { margin: 0; font-size: 17px; line-height: 1.2; }
  .mode-label { color: #ff6ab5; font-size: 14px; font-weight: 800; }
  .display { display: flex; align-items: center; justify-content: flex-end; min-width: 0; padding: 0 12px; border: 1px solid #e0e0e0; border-radius: 7px; background: #f8fafc; font-size: 24px; font-weight: 800; line-height: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .keypad { display: grid; gap: 6px; min-height: 0; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); }
  button { min-width: 0; min-height: 0; border: 1px solid #dadce0; border-radius: 7px; background: #ffffff; color: #202124; cursor: var(--upmade-iframe-pointer-cursor, pointer); font: inherit; font-size: 14px; font-weight: 700; line-height: 1; }
  button:hover { background: #f3f4f6; }
  .operator { border-color: #ff6ab5; color: #ff6ab5; }
  .muted { color: #5f6368; }
  .equals { grid-row: span 2; background: #ff6ab5; border-color: #ff6ab5; color: #ffffff; }
  .equals:hover { background: #e65fa3; }
  .zero { grid-column: span 2; }
`;

const CALCULATOR_SCRIPT = `
  const display = document.querySelector('#display');
  const modeLabel = document.querySelector('#mode-label');
  const operatorLabels = { add: '+', subtract: '-', multiply: 'x', divide: '/' };

  const getState = () => ({
    displayValue: String(upmade.state.displayValue ?? '0'),
    storedValue: typeof upmade.state.storedValue === 'number' ? upmade.state.storedValue : null,
    pendingOperator: upmade.state.pendingOperator ?? null,
    shouldReplaceDisplay: typeof upmade.state.shouldReplaceDisplay === 'boolean' ? upmade.state.shouldReplaceDisplay : true,
  });
  const setState = (nextState) => {
    upmade.setState({ ...getState(), ...nextState });
    render();
  };

  const formatNumber = (value) => Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/0+$/, '').replace(/\\.$/, '');
  const parseDisplayValue = () => {
    const value = Number(getState().displayValue);
    return Number.isFinite(value) ? value : 0;
  };
  const runOperation = (left, right, operator) => {
    if (operator === 'add') return left + right;
    if (operator === 'subtract') return left - right;
    if (operator === 'multiply') return left * right;
    if (operator === 'divide') return right === 0 ? 0 : left / right;
    return right;
  };

  const render = () => {
    const state = getState();
    display.textContent = state.displayValue;
    modeLabel.textContent = state.pendingOperator ? operatorLabels[state.pendingOperator] : '';
  };

  const appendDigit = (digit) => {
    const state = getState();
    setState({
      displayValue: state.shouldReplaceDisplay || state.displayValue === '0' ? digit : state.displayValue + digit,
      shouldReplaceDisplay: false,
    });
  };
  const appendDecimal = () => {
    const state = getState();
    if (state.shouldReplaceDisplay) return setState({ displayValue: '0.', shouldReplaceDisplay: false });
    if (!state.displayValue.includes('.')) setState({ displayValue: state.displayValue + '.' });
  };
  const chooseOperator = (operator) => {
    const state = getState();
    const current = parseDisplayValue();
    setState({
      storedValue: state.pendingOperator && state.storedValue !== null ? runOperation(state.storedValue, current, state.pendingOperator) : current,
      pendingOperator: operator,
      shouldReplaceDisplay: true,
    });
  };
  const calculate = () => {
    const state = getState();
    if (state.storedValue === null || !state.pendingOperator) return;
    setState({
      displayValue: formatNumber(runOperation(state.storedValue, parseDisplayValue(), state.pendingOperator)),
      storedValue: null,
      pendingOperator: null,
      shouldReplaceDisplay: true,
    });
  };
  const applyAction = (action) => {
    if (action === 'equals') return calculate();
    if (action === 'decimal') return appendDecimal();
    if (action === 'clear') setState({ displayValue: '0', storedValue: null, pendingOperator: null, shouldReplaceDisplay: true });
  };

  document.querySelectorAll('[data-digit]').forEach((button) => button.addEventListener('click', () => appendDigit(button.dataset.digit)));
  document.querySelectorAll('[data-operator]').forEach((button) => button.addEventListener('click', () => chooseOperator(button.dataset.operator)));
  document.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => applyAction(button.dataset.action)));
  addEventListener('upmadestatechange', render);
  render();
`;

export function createDevCalculator(): UpmadeIframeObject {
  const calculator = new UpmadeIframeObject({
    name: CALCULATOR_TITLE,
    title: CALCULATOR_TITLE,
    content: { html: CALCULATOR_HTML, css: CALCULATOR_CSS, script: CALCULATOR_SCRIPT },
    state: { displayValue: '0', storedValue: null, pendingOperator: null, shouldReplaceDisplay: true },
    translateX: -140,
    translateY: -160,
    width: 280,
    height: 320,
    borderRadius: 12,
    boxShadow: '0 12px 32px rgba(32, 33, 36, 0.12)',
  });
  calculator.isRotatable = false;
  return calculator;
}

/** Adds the calculator once the editor is ready, unless the workspace already has one (e.g. restored from storage). */
export function addDevCalculator(editor: HTMLUpmadeEditorElement) {
  editor.addEventListener(
    'isReady',
    async () => {
      const objects = await editor.getAllObjects();
      if (objects.some(object => object instanceof UpmadeIframeObject && object.title === CALCULATOR_TITLE)) {
        return;
      }
      await editor.addObject(createDevCalculator());
    },
    { once: true },
  );
}
