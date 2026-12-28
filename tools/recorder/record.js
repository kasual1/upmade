require('dotenv').config();
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('@playwright/test');
const { installRecorderCursor } = require('./cursor');
const { installRecorderWatermark } = require('./watermark');

const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 360;
const DEFAULT_OUT_DIR = path.join(__dirname, 'recordings');
const PROFILE_DIR = path.join(__dirname, '.profile');
const ICON_REGISTRY = path.join(__dirname, '../../libs/core/src/classes/registries/icon-registry.class.ts');
// Same hotspot UpmadeCursorHelper.getCursor() uses for the default cursor.
const CURSOR_HOTSPOT = { x: 4, y: 4 };
const WATERMARK_TEXT = 'upmade.io';
// The Upmade logo: the pink agent (written by apps/website/scripts/generate-icons.mjs).
const WATERMARK_LOGO = path.join(__dirname, '../../apps/website/static/img/logo.svg');

function getArgValue(name) {
	const prefix = `--${name}=`;
	const found = process.argv.find((arg) => arg.startsWith(prefix));
	return found ? found.slice(prefix.length) : undefined;
}

function hasFlag(name) {
	return process.argv.includes(`--${name}`);
}

function toDimension(value, fallback, label) {
	if (!value) {
		return fallback;
	}

	const parsed = Number.parseInt(value, 10);
	if (Number.isNaN(parsed) || parsed <= 0 || String(parsed) !== value) {
		throw new Error(`Invalid ${label} "${value}". Use a positive integer.`);
	}

	return parsed;
}

function toUrl(value) {
	if (!value) {
		throw new Error('Missing --url. Example: npm run record -- --url=https://app.upmade.io');
	}

	try {
		return new URL(value).toString();
	} catch {
		throw new Error(`Invalid url "${value}".`);
	}
}

// Reads the engine's default cursor (the `mousePointer` icon) so the recording
// shows the same cursor as the Upmade engine.
function loadEngineCursorSvg() {
	const source = fs.readFileSync(ICON_REGISTRY, 'utf8');
	const match = source.match(/^\s*mousePointer:\s*'([^']*)'/m);
	if (!match) {
		throw new Error(`Could not find the mousePointer icon in ${ICON_REGISTRY}.`);
	}

	return match[1].replace(/currentColor/g, 'black');
}

/**
 * Reads the Upmade logo for the watermark: its viewBox and its drawing as a tree of { tag, attrs, children } (the
 * page builds elements from it rather than parsing an SVG string, so pages with Trusted Types still show it). The
 * file is our own generated SVG: elements and attributes only, no text or comments.
 */
function loadWatermarkLogo() {
	const source = fs.readFileSync(WATERMARK_LOGO, 'utf8');
	const viewBox = source.match(/<svg\b[^>]*\bviewBox="([^"]+)"/)?.[1];
	const root = { tag: 'svg', attrs: {}, children: [] };
	const stack = [];
	for (const [, closing, tag, attrText, selfClosing] of source.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
		if (closing) {
			stack.pop();
			continue;
		}
		if (tag === 'svg') {
			stack.push(root);
			continue;
		}
		const attrs = Object.fromEntries([...attrText.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
		const node = { tag, attrs, children: [] };
		stack[stack.length - 1].children.push(node);
		if (!selfClosing) stack.push(node);
	}
	if (!viewBox || !root.children.length) {
		throw new Error(`Could not read the Upmade logo from ${WATERMARK_LOGO}.`);
	}

	return { viewBox, nodes: root.children };
}

function defaultName() {
	return new Date().toISOString().replace(/[:.]/g, '-');
}

(async function record() {
	let context;
	let tempDir;

	try {
		const url = toUrl(getArgValue('url'));
		const width = toDimension(getArgValue('width'), DEFAULT_WIDTH, 'width');
		const height = toDimension(getArgValue('height'), DEFAULT_HEIGHT, 'height');
		const name = getArgValue('name') || defaultName();
		const outDir = path.resolve(getArgValue('out') || DEFAULT_OUT_DIR);
		const withCursor = !hasFlag('no-cursor');
		const withWatermark = !hasFlag('no-watermark');
		const fresh = hasFlag('fresh');
		const headless = hasFlag('headless');

		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upmade-recorder-'));
		const profileDir = fresh ? path.join(tempDir, 'profile') : PROFILE_DIR;
		const videoDir = path.join(tempDir, 'video');

		context = await chromium.launchPersistentContext(profileDir, {
			headless,
			// We handle stop signals ourselves so the video can be finalized before exit.
			handleSIGINT: false,
			handleSIGTERM: false,
			handleSIGHUP: false,
			viewport: { width, height },
			deviceScaleFactor: 1,
			// The browser itself has to run at that scale too. Chromium does not pass an emulated scale on to sandboxed
			// iframes (e.g. Upmade's iframe objects), so on a display scaled to 125% their pages would be laid out 25% too
			// large and get cut off.
			args: ['--force-device-scale-factor=1'],
			// Without an explicit size Playwright scales the video down to fit 800x800.
			recordVideo: { dir: videoDir, size: { width, height } },
		});

		if (withCursor) {
			await context.addInitScript(installRecorderCursor, { svg: loadEngineCursorSvg(), hotspot: CURSOR_HOTSPOT });
		}

		if (withWatermark) {
			await context.addInitScript(installRecorderWatermark, { text: WATERMARK_TEXT, logo: loadWatermarkLogo() });
		}

		const page = context.pages()[0] || (await context.newPage());
		const video = page.video();

		const stopped = new Promise((resolve) => {
			page.once('close', resolve);
			context.once('close', resolve);
			// Keep listening (not once) so a repeated Ctrl+C doesn't kill us mid-save.
			process.on('SIGINT', resolve);
			process.on('SIGTERM', resolve);
		});

		await page.goto(url, { waitUntil: 'load' });

		const extras = [withCursor && 'cursor', withWatermark && 'watermark'].filter(Boolean);
		console.log(`Recording ${url} at ${width}x${height}${extras.length ? ` with ${extras.join(' and ')}` : ''}.`);
		console.log('Close the browser window or press Ctrl+C to stop.');

		await stopped;
		await context.close().catch(() => {});

		fs.mkdirSync(outDir, { recursive: true });
		const target = path.join(outDir, `${name}.webm`);
		// The browser may already be gone (window closed by the user), so copy the
		// finished file instead of using video.saveAs(), which needs a live connection.
		fs.copyFileSync(await video.path(), target);

		console.log(`Saved ${target} (${width}x${height})`);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
		if (context) {
			await context.close().catch(() => {});
		}
	} finally {
		if (tempDir) {
			fs.rmSync(tempDir, { recursive: true, force: true });
		}
	}
})();
