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
      <output id="display">0</output>
      <button id="clear" class="wide">Clear</button>
      <button class="accent" data-operator="/" aria-label="Divide">÷</button>
      <button>7</button><button>8</button><button>9</button>
      <button class="accent" data-operator="*" aria-label="Multiply">×</button>
      <button>4</button><button>5</button><button>6</button>
      <button class="accent" data-operator="-" aria-label="Subtract">−</button>
      <button>1</button><button>2</button><button>3</button>
      <button class="accent" data-operator="+" aria-label="Add">+</button>
      <button class="zero">0</button><button>.</button>
      <button id="equals" class="accent" aria-label="Equals">=</button>
    </main>
  `,
    css: `
    :root { background: transparent; }
    body { color: ${system.text}; font-family: ${system.font}; }
    main { box-sizing: border-box; display: grid; grid-template: 1.3fr repeat(5, 1fr) / repeat(4, 1fr); gap: 6px; height: 100%; padding: 12px; border: 3px solid ${system.accent}; border-radius: ${system.corners}; background: ${system.background}; }
    #display { grid-column: 1 / -1; align-self: center; overflow: hidden; padding: 0 6px; text-align: right; font-size: 28px; font-weight: 700; }
    button { min-width: 0; padding: 0; border: 0; border-radius: calc(${system.corners} / 2); background: #ffffff; color: inherit; font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; }
    button:hover { opacity: 0.8; }
    .accent { background: ${system.accent}; color: ${system.textOnAccent}; }
    .wide { grid-column: span 3; }
    .zero { grid-column: span 2; }
  `,
    script: `
    var display = document.getElementById("display");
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

    function calculate() {
      var value = Number(display.textContent);
      if (operator === "+") value = stored + value;
      if (operator === "-") value = stored - value;
      if (operator === "*") value = stored * value;
      if (operator === "/") value = stored / value;
      operator = null;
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
        operator = null;
        show(0);
      } else if (button.id === "equals") {
        calculate();
      } else if (button.dataset.operator) {
        // Two operators in a row: the second one counts.
        if (!startsNew) calculate();
        stored = Number(display.textContent);
        operator = button.dataset.operator;
        startsNew = true;
      } else {
        type(button.textContent);
      }
    });
  `,
  };
}
