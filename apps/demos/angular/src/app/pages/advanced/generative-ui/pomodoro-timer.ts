/*
 * The widget the generative UI demos' script builds: the code a model would write for a pomodoro timer. It works like
 * the one of the Generative UI example (pages/examples/generative-ui/mock-transport.ts), in the style of our website.
 */
export const POMODORO_TIMER = {
  name: 'Pomodoro Timer',
  html: `
    <main>
      <h1>Focus session</h1>
      <div class="ring">
        <svg viewBox="0 0 260 260" aria-hidden="true">
          <circle class="outline" cx="130" cy="130" r="115"></circle>
          <circle class="track" cx="130" cy="130" r="115"></circle>
          <circle id="progress" cx="130" cy="130" r="115"></circle>
        </svg>
        <div id="time" role="timer">25:00</div>
      </div>
      <div class="actions">
        <button id="toggle" type="button">Start</button>
        <button id="reset" type="button">Reset</button>
      </div>
    </main>
  `,
  css: `
    :root { background: transparent; }
    body { color: #0a0a0a; font-family: Inter, system-ui, sans-serif; }
    main { box-sizing: border-box; display: grid; justify-items: center; align-content: space-evenly; height: 100%; padding: 6px; border: 3px solid #0a0a0a; border-radius: 22px; background: linear-gradient(#ffffff, #ffd5ea); }
    h1 { margin: 0; font-size: 17px; font-weight: 800; letter-spacing: -0.01em; }
    .ring { position: relative; width: 190px; height: 190px; }
    svg { display: block; width: 100%; height: 100%; transform: rotate(-90deg); }
    circle { fill: none; stroke-width: 18; }
    .outline { fill: #ffffff; stroke: #0a0a0a; stroke-width: 25; }
    .track { stroke: #ffffff; }
    #progress { stroke: #ff6ab5; transition: stroke-dashoffset 250ms linear; }
    #time { position: absolute; inset: 0; display: grid; place-items: center; font-size: 42px; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .actions { display: flex; gap: 10px; }
    button { min-width: 94px; height: 38px; border: 2.5px solid #0a0a0a; border-radius: 14px; background: linear-gradient(#ffffff, #f1f1ee 65%); box-shadow: inset 0 -3px 0 rgba(10, 10, 10, 0.08); color: inherit; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transform-origin: 50% 100%; transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1); }
    button:hover { transform: translateY(-1px); }
    button:active { transform: scale(1.04, 0.9); transition-duration: 0.06s; }
    button:focus-visible { outline: 2.5px solid #4a7dff; outline-offset: 2px; }
    #toggle { background: linear-gradient(rgba(255, 255, 255, 0.2), transparent 65%) #ff6ab5; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  `,
  script: `
    var TOTAL = 25 * 60;
    var LENGTH = 2 * Math.PI * 115;
    var remaining = TOTAL;
    var timer = null;
    var progress = document.getElementById("progress");
    var time = document.getElementById("time");
    var toggle = document.getElementById("toggle");
    progress.style.strokeDasharray = LENGTH;

    function render() {
      var seconds = remaining % 60;
      time.textContent = Math.floor(remaining / 60) + ":" + (seconds < 10 ? "0" : "") + seconds;
      progress.style.strokeDashoffset = LENGTH * (1 - remaining / TOTAL);
      toggle.textContent = timer ? "Pause" : "Start";
    }

    function pause() {
      clearInterval(timer);
      timer = null;
    }

    toggle.addEventListener("click", function () {
      if (timer) {
        pause();
      } else {
        timer = setInterval(function () {
          remaining = Math.max(remaining - 1, 0);
          if (!remaining) {
            pause();
          }
          render();
        }, 1000);
      }
      render();
    });

    document.getElementById("reset").addEventListener("click", function () {
      pause();
      remaining = TOTAL;
      render();
    });

    render();
  `,
};
