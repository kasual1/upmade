import type { UpmadeIframeContent } from "@upmade/react-editor";

export type RuntimeIframeDefinition = {
  name: string;
  content: UpmadeIframeContent;
  initialState: Record<string, unknown>;
};

export const mockChatPrompts = [
  "Create a simple calculator widget with basic arithmetic operations.",
  "Turn that calculator into a small scientific calculator with a few extra functions.",
  "Add a toggle at the top so users can switch between simple and scientific calculator modes.",
];

const calculatorCss = `
  :root { color: #0a0a0a; background: transparent; }
  body { display: flex; margin: 0; padding: 0; box-sizing: border-box; font-family: Inter, system-ui, sans-serif; }
  .calculator-card { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 48px) minmax(0, 1fr); gap: 9px; width: 100%; height: 100%; min-height: 0; padding: 13px; border: 3px solid #0a0a0a; border-radius: 22px; box-sizing: border-box; overflow: hidden; background: linear-gradient(#ffffff, #f1f1ee); }
  .calculator-card.has-toggle { grid-template-rows: auto auto minmax(0, 42px) minmax(0, 1fr); gap: 7px; }
  .header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 4px; }
  h2 { margin: 0; font-size: 16px; font-weight: 800; line-height: 1.2; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pending { display: grid; flex: none; place-items: center; min-width: 36px; height: 28px; padding: 0 8px; border: 2.5px solid #0a0a0a; border-radius: 11px; box-sizing: border-box; background: linear-gradient(#8fd0ff, #6fc3ff 65%); font-size: 16px; font-weight: 800; line-height: 1; }
  .pending:empty { visibility: hidden; }
  .display { display: block; align-content: center; min-width: 0; min-height: 0; padding: 0 16px; border: 3px solid #0a0a0a; border-radius: 18px; box-sizing: border-box; background: linear-gradient(#e9f5ff, #cdebff); font-size: 25px; font-weight: 800; line-height: 1.2; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .keypad { display: grid; gap: 6px; min-height: 0; }
  .simple-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); }
  .scientific-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); }
  button { min-width: 0; min-height: 0; padding: 0; border: 2.5px solid #0a0a0a; border-radius: 13px; box-sizing: border-box; background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: #0a0a0a; cursor: var(--upmade-iframe-pointer-cursor, pointer); font-family: inherit; font-size: 15px; font-weight: 700; line-height: 1; transform-origin: 50% 100%; transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1), box-shadow 0.2s; }
  button:hover { transform: translateY(-1px); }
  button:focus-visible { outline: 2.5px solid #4a7dff; outline-offset: 1px; }
  button:active { transform: scale(1.04, 0.9); box-shadow: inset 0 -1px 0 rgba(10, 10, 10, 0.08); transition-duration: 0.06s; }
  .accent { background: linear-gradient(#8fd0ff, #6fc3ff 65%); }
  .equals { grid-row: span 2; font-size: 20px; }
  .zero { grid-column: span 2; }
  .has-toggle .keypad { gap: 5px; }
  .has-toggle .keypad button { border-radius: 10px; font-size: 14px; }
  .has-toggle .keypad .equals { font-size: 20px; }
  .toggle { display: grid; grid-template-columns: 1fr 1fr; border: 2.5px solid #0a0a0a; border-radius: 12px; background: #ffffff; overflow: hidden; }
  .toggle button { height: 24px; border: 0; border-radius: 0; background: transparent; box-shadow: none; font-size: 12px; transform: none; }
  .toggle button.active { background: linear-gradient(#8fd0ff, #6fc3ff 65%); }
  .toggle button:focus-visible { outline-offset: -4px; }
  .is-simple .scientific-only { display: none; }
  .is-simple .scientific-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .has-toggle.is-simple [data-operator='add'] { grid-column: 4; grid-row: 2; }
  .has-toggle.is-simple .equals { grid-column: 4; grid-row: 3 / span 2; }
  @media (prefers-reduced-motion: reduce) { button { transition: none; } }
`;

const calculatorScript = `
  const root = document.querySelector('.calculator-card');
  const display = document.querySelector('#display');
  const pending = document.querySelector('#pending');
  const toggleButtons = Array.from(document.querySelectorAll('[data-mode]'));
  const operatorLabels = { add: '+', subtract: '−', multiply: '×', divide: '÷' };

  const getState = () => ({
    displayValue: String(upmade.state.displayValue ?? '0'),
    storedValue: typeof upmade.state.storedValue === 'number' ? upmade.state.storedValue : null,
    pendingOperator: upmade.state.pendingOperator ?? null,
    shouldReplaceDisplay: typeof upmade.state.shouldReplaceDisplay === 'boolean' ? upmade.state.shouldReplaceDisplay : true,
    mode: upmade.state.mode === 'scientific' ? 'scientific' : 'simple',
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
  const runOperation = (leftValue, rightValue, operator) => {
    if (operator === 'add') return leftValue + rightValue;
    if (operator === 'subtract') return leftValue - rightValue;
    if (operator === 'multiply') return leftValue * rightValue;
    if (operator === 'divide') return rightValue === 0 ? 0 : leftValue / rightValue;
    return rightValue;
  };

  const render = () => {
    const state = getState();
    display.textContent = state.displayValue;
    pending.textContent = state.pendingOperator ? operatorLabels[state.pendingOperator] : '';
    if (root) root.classList.toggle('is-simple', state.mode !== 'scientific');
    toggleButtons.forEach((button) => {
      const isActive = button.dataset.mode === state.mode;
      button.classList.toggle('active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
  };

  const appendDigit = (digit) => {
    const state = getState();
    setState({
      displayValue: state.shouldReplaceDisplay ? digit : state.displayValue === '0' ? digit : state.displayValue + digit,
      shouldReplaceDisplay: false,
    });
  };

  const appendDecimal = () => {
    const state = getState();
    if (state.shouldReplaceDisplay) {
      setState({ displayValue: '0.', shouldReplaceDisplay: false });
      return;
    }
    if (!state.displayValue.includes('.')) setState({ displayValue: state.displayValue + '.' });
  };

  const chooseOperator = (operator) => {
    const state = getState();
    const currentValue = parseDisplayValue();
    setState({
      storedValue: state.pendingOperator && state.storedValue !== null ? runOperation(state.storedValue, currentValue, state.pendingOperator) : currentValue,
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

  const applyFunction = (action) => {
    const value = parseDisplayValue();
    if (action === 'clear') setState({ displayValue: '0', storedValue: null, pendingOperator: null, shouldReplaceDisplay: true });
    if (action === 'decimal') appendDecimal();
    if (action === 'pi') setState({ displayValue: formatNumber(Math.PI), shouldReplaceDisplay: true });
    if (action === 'sqrt') setState({ displayValue: formatNumber(Math.sqrt(Math.max(value, 0))), shouldReplaceDisplay: true });
    if (action === 'square') setState({ displayValue: formatNumber(value * value), shouldReplaceDisplay: true });
    if (action === 'sin') setState({ displayValue: formatNumber(Math.sin(value)), shouldReplaceDisplay: true });
    if (action === 'cos') setState({ displayValue: formatNumber(Math.cos(value)), shouldReplaceDisplay: true });
  };

  document.querySelectorAll('[data-digit]').forEach((button) => button.addEventListener('click', () => appendDigit(button.dataset.digit)));
  document.querySelectorAll('[data-operator]').forEach((button) => button.addEventListener('click', () => chooseOperator(button.dataset.operator)));
  document.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => button.dataset.action === 'equals' ? calculate() : applyFunction(button.dataset.action)));
  toggleButtons.forEach((button) => button.addEventListener('click', () => setState({ mode: button.dataset.mode })));
  addEventListener('upmadestatechange', render);
  render();
`;

const simpleHtml = `
        <main class="calculator-card is-simple">
          <div class="header"><h2>Simple Calculator</h2><span id="pending" class="pending"></span></div>
          <output id="display" class="display" aria-live="polite">0</output>
          <div class="keypad simple-grid">
            <button class="accent" type="button" data-action="clear" aria-label="Clear">C</button>
            <button class="accent" type="button" data-operator="divide" aria-label="Divide">÷</button>
            <button class="accent" type="button" data-operator="multiply" aria-label="Multiply">×</button>
            <button class="accent" type="button" data-operator="subtract" aria-label="Subtract">−</button>
            <button type="button" data-digit="7">7</button><button type="button" data-digit="8">8</button><button type="button" data-digit="9">9</button><button class="accent" type="button" data-operator="add" aria-label="Add">+</button>
            <button type="button" data-digit="4">4</button><button type="button" data-digit="5">5</button><button type="button" data-digit="6">6</button><button class="accent equals" type="button" data-action="equals" aria-label="Equals">=</button>
            <button type="button" data-digit="1">1</button><button type="button" data-digit="2">2</button><button type="button" data-digit="3">3</button>
            <button class="zero" type="button" data-digit="0">0</button><button type="button" data-action="decimal" aria-label="Decimal point">.</button>
          </div>
        </main>
      `;

const scientificHtml = `
        <main class="calculator-card">
          <div class="header"><h2>Scientific Calculator</h2><span id="pending" class="pending"></span></div>
          <output id="display" class="display" aria-live="polite">0</output>
          <div class="keypad scientific-grid">
            <button class="accent" type="button" data-action="clear" aria-label="Clear">C</button><button type="button" data-action="sqrt">√</button><button type="button" data-action="square">x²</button><button type="button" data-action="sin">sin</button><button type="button" data-action="cos">cos</button>
            <button type="button" data-action="pi">π</button><button class="accent" type="button" data-operator="divide" aria-label="Divide">÷</button><button class="accent" type="button" data-operator="multiply" aria-label="Multiply">×</button><button class="accent" type="button" data-operator="subtract" aria-label="Subtract">−</button><button class="accent" type="button" data-operator="add" aria-label="Add">+</button>
            <button type="button" data-digit="7">7</button><button type="button" data-digit="8">8</button><button type="button" data-digit="9">9</button><button type="button" data-digit="4">4</button><button type="button" data-digit="5">5</button>
            <button type="button" data-digit="6">6</button><button type="button" data-digit="1">1</button><button type="button" data-digit="2">2</button><button type="button" data-digit="3">3</button><button class="accent equals" type="button" data-action="equals" aria-label="Equals">=</button>
            <button class="zero" type="button" data-digit="0">0</button><button type="button" data-action="decimal" aria-label="Decimal point">.</button>
          </div>
        </main>
      `;

const toggleHtml = `
        <main class="calculator-card has-toggle is-simple">
          <div class="header"><h2>Adaptive Calculator</h2><span id="pending" class="pending"></span></div>
          <div class="toggle" aria-label="Calculator mode"><button type="button" data-mode="simple">Simple</button><button type="button" data-mode="scientific">Scientific</button></div>
          <output id="display" class="display" aria-live="polite">0</output>
          <div class="keypad scientific-grid">
            <button class="accent" type="button" data-action="clear" aria-label="Clear">C</button><button class="scientific-only" type="button" data-action="sqrt">√</button><button class="scientific-only" type="button" data-action="square">x²</button><button class="scientific-only" type="button" data-action="sin">sin</button><button class="scientific-only" type="button" data-action="cos">cos</button>
            <button class="scientific-only" type="button" data-action="pi">π</button><button class="accent" type="button" data-operator="divide" aria-label="Divide">÷</button><button class="accent" type="button" data-operator="multiply" aria-label="Multiply">×</button><button class="accent" type="button" data-operator="subtract" aria-label="Subtract">−</button><button class="accent" type="button" data-operator="add" aria-label="Add">+</button>
            <button type="button" data-digit="7">7</button><button type="button" data-digit="8">8</button><button type="button" data-digit="9">9</button><button type="button" data-digit="4">4</button><button type="button" data-digit="5">5</button>
            <button type="button" data-digit="6">6</button><button type="button" data-digit="1">1</button><button type="button" data-digit="2">2</button><button type="button" data-digit="3">3</button><button class="accent equals" type="button" data-action="equals" aria-label="Equals">=</button>
            <button class="zero" type="button" data-digit="0">0</button><button type="button" data-action="decimal" aria-label="Decimal point">.</button>
          </div>
        </main>
      `;

export const mockComponentDefinitions: RuntimeIframeDefinition[] = [
  {
    name: "Simple calculator",
    content: { html: simpleHtml, css: calculatorCss, script: calculatorScript },
    initialState: { displayValue: "0", storedValue: null, pendingOperator: null, shouldReplaceDisplay: true, mode: "simple" },
  },
  {
    name: "Scientific calculator",
    content: { html: scientificHtml, css: calculatorCss, script: calculatorScript },
    initialState: { displayValue: "0", storedValue: null, pendingOperator: null, shouldReplaceDisplay: true, mode: "scientific" },
  },
  {
    name: "Toggle calculator",
    content: { html: toggleHtml, css: calculatorCss, script: calculatorScript },
    initialState: { displayValue: "0", storedValue: null, pendingOperator: null, shouldReplaceDisplay: true, mode: "simple" },
  },
];
