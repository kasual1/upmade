/*
 * The widget the generative UI demos' script builds: the code a model would write for a pomodoro timer. Copied from
 * the Generative UI example (pages/examples/generative-ui/mock-transport.ts).
 */
export const POMODORO_TIMER = {
  name: 'Pomodoro Timer',
  html: `
    <main>
      <h1>Focus session</h1>
      <div class="ring">
        <svg viewBox="0 0 260 260" aria-hidden="true">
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
    body { display: grid; place-items: center; background: #fff7f5; color: #3b1d17; font-family: system-ui, sans-serif; }
    main { display: grid; justify-items: center; gap: 24px; }
    h1 { margin: 0; font-size: 22px; }
    .ring { position: relative; width: 260px; height: 260px; }
    svg { width: 100%; height: 100%; transform: rotate(-90deg); }
    circle { fill: none; stroke-width: 14; }
    .track { stroke: #fbdcd5; }
    #progress { stroke: #e5533d; stroke-linecap: round; transition: stroke-dashoffset 250ms linear; }
    #time { position: absolute; inset: 0; display: grid; place-items: center; font-size: 56px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .actions { display: flex; gap: 12px; }
    button { min-width: 112px; height: 44px; border: 0; border-radius: 12px; background: #fbdcd5; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
    #toggle { background: #e5533d; color: #ffffff; }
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
