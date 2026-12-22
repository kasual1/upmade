/** The parts of a design system the calculator uses. */
export interface DesignSystem {
  background: string;
  text: string;
  accent: string;
  textOnAccent: string;
  corners: string;
  font: string;
}

/** The widget the instructions demo's script builds: the code a model would write for a calculator that follows a design system. */
export function createCalculator(system: DesignSystem): { name: string; html: string; css: string; script: string } {
  return {
    name: 'Calculator',
    html: `
    <main>
      <header><h1>Calculator</h1><span id="pending"></span></header>
      <output id="display">0</output>
      <div class="keypad">
        <button id="clear" class="accent" aria-label="Clear">C</button>
        <button class="accent" data-operator="÷" aria-label="Divide">÷</button>
        <button class="accent" data-operator="×" aria-label="Multiply">×</button>
        <button class="accent" data-operator="−" aria-label="Subtract">−</button>
        <button>7</button><button>8</button><button>9</button>
        <button class="accent" data-operator="+" aria-label="Add">+</button>
        <button>4</button><button>5</button><button>6</button>
        <button id="equals" class="accent" aria-label="Equals">=</button>
        <button>1</button><button>2</button><button>3</button>
        <button class="zero">0</button><button aria-label="Decimal point">.</button>
      </div>
    </main>
  `,
    css: `
    :root { background: transparent; }
    body { color: ${system.text}; font-family: ${system.font}; }
    main { box-sizing: border-box; display: grid; grid-template: auto 44px minmax(0, 1fr) / minmax(0, 1fr); gap: 8px; height: 100%; padding: 11px; border: 3px solid; border-radius: ${system.corners}; background: linear-gradient(#ffffff, ${system.background} 65%); }
    header { display: flex; align-items: center; justify-content: space-between; padding: 0 4px; }
    h1 { margin: 0; font-size: 15px; font-weight: 800; }
    #pending { display: grid; place-items: center; box-sizing: border-box; min-width: 34px; height: 26px; border: 2.5px solid ${system.text}; border-radius: calc(${system.corners} * 0.4); background: ${system.accent}; color: ${system.textOnAccent}; font-size: 15px; font-weight: 800; line-height: 1; }
    #pending:empty { visibility: hidden; }
    #display { align-content: center; overflow: hidden; padding: 0 12px; border: 3px solid; border-radius: calc(${system.corners} * 0.7); background: linear-gradient(#ffffff, ${system.background}); text-align: right; font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; }
    .keypad { display: grid; grid-template: repeat(5, minmax(0, 1fr)) / repeat(4, minmax(0, 1fr)); gap: 6px; }
    button { padding: 0; border: 2.5px solid ${system.text}; border-radius: calc(${system.corners} * 0.5); background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: inherit; font: inherit; font-size: 15px; font-weight: 700; line-height: 1; cursor: pointer; transform-origin: 50% 100%; transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1); }
    button:hover { transform: translateY(-1px); }
    button:active { transform: scale(1.04, 0.9); transition-duration: 0.06s; }
    button:focus-visible { outline: 2.5px solid #4a7dff; outline-offset: 1px; }
    .accent { background: linear-gradient(rgba(255, 255, 255, 0.2), transparent 65%) ${system.accent}; color: ${system.textOnAccent}; }
    .zero { grid-column: span 2; }
    #equals { grid-row: span 2; font-size: 20px; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  `,
    script: `
    var display = document.getElementById("display");
    var pending = document.getElementById("pending");
    var stored = null;
    var operator = null;
    var startsNew = true;

    // As precise as fits the display: 10 characters.
    function format(value) {
      if (!Number.isFinite(value)) return "Error";
      for (var digits = 10; digits > 0; digits--) {
        var text = String(Number(value.toPrecision(digits)));
        if (text.length <= 10) return text;
      }
      return value.toExponential(3);
    }

    function show(value) {
      display.textContent = format(value);
      startsNew = true;
    }

    // The operator that waits for its second number, also shown in the header.
    function setOperator(next) {
      operator = next;
      pending.textContent = next || "";
    }

    function calculate() {
      var value = Number(display.textContent);
      if (operator === "+") value = stored + value;
      if (operator === "−") value = stored - value;
      if (operator === "×") value = stored * value;
      if (operator === "÷") value = stored / value;
      setOperator(null);
      show(value);
    }

    function type(key) {
      var text = startsNew ? "0" : display.textContent;
      if ((key === "." && text.includes(".")) || text.length > 9) return;
      display.textContent = text === "0" && key !== "." ? key : text + key;
      startsNew = false;
    }

    document.querySelector("main").addEventListener("click", function (event) {
      var button = event.target.closest("button");
      if (!button) return;
      if (button.id === "clear") {
        setOperator(null);
        show(0);
      } else if (button.id === "equals") {
        calculate();
      } else if (button.dataset.operator) {
        // Two operators in a row: the second one counts.
        if (!startsNew) calculate();
        stored = Number(display.textContent);
        setOperator(button.dataset.operator);
        startsNew = true;
      } else {
        type(button.textContent);
      }
    });
  `,
  };
}
