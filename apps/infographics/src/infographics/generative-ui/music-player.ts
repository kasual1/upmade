import { MODEL_IFRAME_CONTENT_SECURITY_POLICY, UpmadeIframeObject, type UpmadeIframeContent } from '@upmade/react-editor';
import tilted from '../agentic-canvas/covers/tilted.svg?raw';
import { centeredBox } from '../shared/stage';
import { WIDGET_CSS } from '../shared/widget-style';

/** Where the music player is: centered on the origin of the canvas. */
export const MUSIC_PLAYER_BOX = centeredBox(320, 520);

/** The first cover of the agentic canvas infographic, as an element of the page that can be picked. */
const COVER = tilted
  .trim()
  .replace('<svg ', '<svg class="cover" data-upmade-id="album-cover" role="img" aria-label="Album cover of Full Control" ');

const MUSIC_PLAYER: UpmadeIframeContent = {
  html: `<main class="player" data-upmade-id="player">
  ${COVER}

  <header class="track-info" data-upmade-id="track-info">
    <h1 data-upmade-id="track-title">Full Control</h1>
    <p data-upmade-id="artist">Luca Moulin Beau</p>
  </header>

  <div class="progress" data-upmade-id="progress">
    <div class="track"><div class="fill"></div></div>
    <div class="times"><span data-upmade-id="elapsed">1:24</span><span data-upmade-id="duration">3:41</span></div>
  </div>

  <div class="controls" data-upmade-id="controls">
    <button type="button" class="key" data-upmade-id="previous-button" aria-label="Previous track">
      <svg viewBox="0 0 24 24"><rect x="5" y="6" width="2.5" height="12" rx="1" /><path d="M19 6.5v11L9.5 12z" /></svg>
    </button>
    <button type="button" class="key play" data-upmade-id="play-button" aria-label="Play">
      <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
    </button>
    <button type="button" class="key" data-upmade-id="next-button" aria-label="Next track">
      <svg viewBox="0 0 24 24"><rect x="16.5" y="6" width="2.5" height="12" rx="1" /><path d="M5 6.5v11l9.5-5.5z" /></svg>
    </button>
  </div>
</main>`,
  css: `${WIDGET_CSS}.player { display: flex; flex-direction: column; justify-content: space-between; padding: 20px;
  background: linear-gradient(#ffffff, #ffe3f1); }
.cover { display: block; width: 100%; height: auto; }
.track-info h1 { margin: 0; font-size: 22px; font-weight: 800; line-height: 1.2; letter-spacing: -0.02em; }
.track-info p { margin: 2px 0 0; font-size: 15px; color: #5c5c5c; }
.track { box-sizing: border-box; height: 14px; border: 2.5px solid #0a0a0a; border-radius: 7px; background: #ffffff; overflow: hidden; }
.fill { box-sizing: border-box; width: 38%; height: 100%; border-right: 2.5px solid #0a0a0a; background: #ff6ab5; }
.times { display: flex; justify-content: space-between; margin-top: 5px; font-size: 12px; font-weight: 600; color: #5c5c5c;
  font-variant-numeric: tabular-nums; }
.controls { display: flex; align-items: center; justify-content: center; gap: 16px; }
.controls .key { width: 48px; height: 48px; border-radius: 16px; }
.controls svg { width: 22px; height: 22px; fill: currentColor; }
.controls .play { width: 64px; height: 60px; border-radius: 20px; background: linear-gradient(#ff8bc5, #ff6ab5 65%); }
.controls .play svg { width: 30px; height: 30px; }`,
  script: '',
};

/**
 * The page the canvas starts with, so there is something to pick and change before the first prompt. It is set up like
 * the pages Claude adds with `create_iframe` (scripts only, no network): Claude can only read and change such pages.
 */
export function createMusicPlayer(): UpmadeIframeObject {
  return new UpmadeIframeObject({
    name: 'Music player',
    title: 'Music player',
    content: MUSIC_PLAYER,
    sandbox: ['allow-scripts'],
    contentSecurityPolicy: MODEL_IFRAME_CONTENT_SECURITY_POLICY,
    translateX: MUSIC_PLAYER_BOX.x,
    translateY: MUSIC_PLAYER_BOX.y,
    width: MUSIC_PLAYER_BOX.width,
    height: MUSIC_PLAYER_BOX.height,
  });
}
