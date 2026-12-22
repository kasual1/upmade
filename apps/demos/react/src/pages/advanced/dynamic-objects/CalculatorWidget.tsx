import { useEffect, useState } from "react";
import { CALCULATOR_CSS, createCalculatorInitialState, normalizeCalculatorState, operatorLabels, type CalculatorOperator, type CalculatorState } from "./html-calculator";

type CalculatorWidgetProps = {
  initialState?: CalculatorState;
  onStateChange(state: CalculatorState): void;
};

function runOperation(left: number, right: number, operator: CalculatorOperator): number {
  if (operator === "add") return left + right;
  if (operator === "subtract") return left - right;
  if (operator === "multiply") return left * right;
  return right === 0 ? 0 : left / right;
}

export function CalculatorWidget({ initialState, onStateChange }: CalculatorWidgetProps) {
  const [state, setState] = useState(() => normalizeCalculatorState(initialState));
  useEffect(() => onStateChange({ ...state }), [onStateChange, state]);

  const appendDigit = (digit: string) => setState((current) => ({ ...current, displayValue: current.shouldReplaceDisplay ? digit : current.displayValue === "0" ? digit : `${current.displayValue}${digit}`, shouldReplaceDisplay: false }));
  const chooseOperator = (operator: CalculatorOperator) => setState((current) => ({ ...current, storedValue: current.pendingOperator && current.storedValue !== null ? runOperation(current.storedValue, Number(current.displayValue), current.pendingOperator) : Number(current.displayValue), pendingOperator: operator, shouldReplaceDisplay: true }));
  const calculate = () => setState((current) => {
    if (current.storedValue === null || !current.pendingOperator) return current;
    const result = runOperation(current.storedValue, Number(current.displayValue), current.pendingOperator);
    return { ...current, displayValue: Number.isInteger(result) ? String(result) : result.toFixed(4).replace(/0+$/, "").replace(/\.$/, ""), storedValue: null, pendingOperator: null, shouldReplaceDisplay: true };
  });
  const appendDecimal = () => setState((current) => current.shouldReplaceDisplay ? { ...current, displayValue: "0.", shouldReplaceDisplay: false } : current.displayValue.includes(".") ? current : { ...current, displayValue: `${current.displayValue}.` });

  return (
    <div className="calculator-root">
      <style>{CALCULATOR_CSS}</style>
      <section className="calculator-card" aria-label="React calculator">
        <header className="calculator-header">
          <h3 className="calculator-heading">React Calculator</h3>
          <span className="calculator-pending">{state.pendingOperator ? operatorLabels[state.pendingOperator] : ""}</span>
        </header>
        <output className="calculator-display" aria-live="polite">{state.displayValue}</output>
        <div className="calculator-keypad">
          <button type="button" className="calculator-button calculator-button--accent" aria-label="Clear" onClick={() => setState(createCalculatorInitialState())}>C</button>
          <button type="button" className="calculator-button calculator-button--accent" aria-label="Divide" onClick={() => chooseOperator("divide")}>÷</button>
          <button type="button" className="calculator-button calculator-button--accent" aria-label="Multiply" onClick={() => chooseOperator("multiply")}>×</button>
          <button type="button" className="calculator-button calculator-button--accent" aria-label="Subtract" onClick={() => chooseOperator("subtract")}>−</button>
          {["7", "8", "9"].map((digit) => <button key={digit} type="button" className="calculator-button" onClick={() => appendDigit(digit)}>{digit}</button>)}
          <button type="button" className="calculator-button calculator-button--accent" aria-label="Add" onClick={() => chooseOperator("add")}>+</button>
          {["4", "5", "6"].map((digit) => <button key={digit} type="button" className="calculator-button" onClick={() => appendDigit(digit)}>{digit}</button>)}
          <button type="button" className="calculator-button calculator-button--accent calculator-button--equals" aria-label="Equals" onClick={calculate}>=</button>
          {["1", "2", "3"].map((digit) => <button key={digit} type="button" className="calculator-button" onClick={() => appendDigit(digit)}>{digit}</button>)}
          <button type="button" className="calculator-button calculator-button--zero" onClick={() => appendDigit("0")}>0</button>
          <button type="button" className="calculator-button" aria-label="Decimal point" onClick={appendDecimal}>.</button>
        </div>
      </section>
    </div>
  );
}
