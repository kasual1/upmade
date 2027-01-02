import { connect, type UpmadeWidgetClient, type UpmadeWidgetData } from '@upmade/widget/client';
import './styles.css';
import { prepare, toPng } from './images';
import { getTexts, type TextKey } from './texts';
import type { Asset, Photo } from './types';
import { view } from './view';

type Data = Photo['data'];

const SERVICE = 'remove-background';

const widget: UpmadeWidgetClient<Photo> = await connect<Photo>({
  actions: {
    async remove_background(_input, { data, signal }) {
      await removeBackground(data, signal);
      return { removed: true };
    },
  },
  exports: {
    png: async ({ data }) => {
      const shown = data.cutout ?? data.original;
      if (!shown) {
        throw new Error('There is no photo yet.');
      }
      return toPng(await widget.assets.get(shown));
    },
  },
});

let texts = getTexts(widget.context.locale);

// Changing the data

async function removeBackground(data: UpmadeWidgetData<Data>, signal: AbortSignal): Promise<void> {
  const { original } = data.get();
  if (!original) {
    throw new Error('There is no photo yet. Ask the person to add one.');
  }
  if (!widget.services.has(SERVICE)) {
    throw new Error('This app cannot remove backgrounds.');
  }
  const { image } = await widget.services.call(SERVICE, { image: await widget.assets.get(original) }, { signal });
  const cutout = await widget.assets.put(image);
  signal.throwIfAborted();
  if (data.get().original?.$asset !== original.$asset) {
    throw new Error('The photo was replaced in the meantime.');
  }
  await data.update({ cutout });
}

async function importPhoto(file: File): Promise<void> {
  const photo = await prepare(file).catch(() => {
    throw new Error(texts.noImage);
  });
  const original = await widget.assets.put(photo);
  const name = file.name.replace(/\.\w+$/, '').slice(0, 200);
  await widget.data.update({ original, name: name || null, cutout: null });
}

async function download(): Promise<void> {
  const { original, cutout, name } = widget.data.get();
  await widget.files.save(await toPng(await widget.assets.get((cutout ?? original)!)), `${name ?? 'photo'}.png`);
}

// One thing at a time, with a way out and a message if it fails

let task: AbortController | null = null;

async function run(work: (signal: AbortSignal) => Promise<void>, label?: TextKey, canCancel = false): Promise<void> {
  if (task) {
    return;
  }
  const controller = new AbortController();
  task = controller;
  view.error.textContent = '';
  view.busyText.textContent = label ? texts[label] : '';
  view.busy.classList.toggle('visible', !!label);
  view.cancel.hidden = !canCancel;
  view.main.classList.toggle('working', canCancel);
  try {
    await work(controller.signal);
  } catch (error) {
    if (!controller.signal.aborted) {
      view.error.textContent = (error instanceof Error && error.message) || texts.failed;
    }
  } finally {
    task = null;
    view.busy.classList.remove('visible');
    view.main.classList.remove('working');
  }
}

const importFile = (files?: FileList | null) => {
  const file = files?.[0];
  if (file && !widget.context.readOnly) {
    void run(() => importPhoto(file), 'adding');
  }
};

// Showing the data

/** The photos by the id of their file, so that undo shows one at once. */
const images = new Map<string, Promise<string>>();

function getUrl({ $asset }: Asset): Promise<string> {
  const url = images.get($asset) ?? widget.assets.get({ $asset }).then(URL.createObjectURL);
  images.set($asset, url);
  // So that the next change tries again.
  url.catch(() => images.delete($asset));
  return url;
}

async function setImage(image: HTMLImageElement, asset: Asset | undefined): Promise<void> {
  if (!asset) {
    image.removeAttribute('src');
  } else {
    image.src = await getUrl(asset);
    await image.decode();
  }
}

let shown: Data | null = null;
let isComparing = false;

async function show(data: Data): Promise<void> {
  const previous = shown;
  shown = data;
  const { original, cutout, name } = data;
  view.main.classList.toggle('has-photo', !!original);
  widget.setSummary(
    original ? `Photo${name ? ` "${name}"` : ''}${cutout ? ' without its background' : ''}` : 'No photo yet',
  );
  try {
    await Promise.all([setImage(view.before, original), setImage(view.after, cutout)]);
  } catch {
    if (shown === data) {
      view.error.textContent = texts.missing;
    }
    return;
  }
  if (shown !== data) {
    return;
  }
  const { naturalWidth, naturalHeight } = view.before;
  view.frame.style.setProperty('--ratio', String(naturalWidth / naturalHeight || 1));
  view.before.alt = name ?? '';
  view.main.classList.toggle('has-cutout', !!cutout);
  const isNew = !!cutout && !!previous?.original && !previous.cutout;
  view.frame.classList.toggle('reveal', isNew);
  setComparing(isComparing && !!cutout);
}

function setComparing(value: boolean) {
  isComparing = value;
  view.main.classList.toggle('comparing', value);
  view.compare.ariaPressed = String(value);
}

const setSplit = () => view.frame.style.setProperty('--position', `${view.slider.value}%`);

function showContext() {
  const { locale, readOnly, active, canUndo } = widget.context;
  texts = getTexts(locale);
  view.setTexts(texts);
  document.documentElement.lang = locale;
  view.main.classList.toggle('active', active);
  view.main.classList.toggle('read-only', readOnly);
  view.undo.disabled = !canUndo;
}

// Input

const choose = () => view.file.click();
view.empty.addEventListener('click', choose);
view.replace.addEventListener('click', choose);
view.file.addEventListener('change', () => {
  importFile(view.file.files);
  view.file.value = '';
});
addEventListener('paste', event => importFile(event.clipboardData?.files));
addEventListener('dragover', event => {
  event.preventDefault();
  view.main.classList.add('dropping');
});
addEventListener('dragleave', event => {
  if (!event.relatedTarget) {
    view.main.classList.remove('dropping');
  }
});
addEventListener('drop', event => {
  event.preventDefault();
  view.main.classList.remove('dropping');
  importFile(event.dataTransfer?.files);
});

view.main.classList.toggle('can-remove', widget.services.has(SERVICE));
view.remove.addEventListener('click', () => {
  void run(signal => removeBackground(widget.data, signal), 'removing', true);
});
view.cancel.addEventListener('click', () => task?.abort());
view.compare.addEventListener('click', () => {
  view.frame.classList.remove('reveal');
  setComparing(!isComparing);
});
view.slider.addEventListener('input', setSplit);
view.undo.addEventListener('click', () => widget.undo());
view.download.addEventListener('click', () => void run(download));

setSplit();
showContext();
widget.onContextChange(showContext);
widget.data.subscribe(({ data }) => void show(data));
void show(widget.data.get());
widget.ready();
