/*
 * Fails to compile when an app can't register typed widgets and services in one array, or when a service loses the
 * types of its widget. Run by `npm test` with `strict`, as apps compile.
 */
import type {
  UpmadeWidgetOptions as CoreOptions,
  UpmadeWidgetRegistration,
  UpmadeWidgetServiceContext,
} from '../../core/src/interfaces/widget.interface';
import type { UpmadeWidgetDefinition } from '../src/types';

interface Photo {
  data: { name?: string };
  actions: { remove_background: { output: { removed: boolean } } };
  services: {
    'remove-background': { input: { image: Blob }; output: { image: Blob } };
    track: { input: { event: string } };
  };
  exports: 'png';
  resources: 'engine';
}
interface Checklist {
  data: { title: string; items: { [id: string]: { text: string; done: boolean } } };
}

declare const photo: UpmadeWidgetDefinition<Photo>;
declare const checklist: UpmadeWidgetDefinition<Checklist>;
declare const unknownWidget: UpmadeWidgetDefinition;
declare function removeBackground(
  input: { image: Blob },
  context: UpmadeWidgetServiceContext,
): Promise<{ image: Blob }>;

// As an app writes it: without annotations, in a constant outside the component.
const mixed = [
  checklist,
  unknownWidget,
  { widget: checklist, agents: false },
  {
    widget: photo,
    network: ['api.acme.com'],
    services: { 'remove-background': removeBackground, track: ({ event }: { event: string }) => void event },
  },
];
export const registrations: readonly UpmadeWidgetRegistration[] = mixed;

const service = { widget: photo, services: { 'remove-background': removeBackground } };
export const only: readonly UpmadeWidgetRegistration[] = [service];

// Inline in the array.
export const inline: readonly UpmadeWidgetRegistration[] = [
  { widget: photo, services: { 'remove-background': async ({ image }) => ({ image }) } },
  checklist,
];

const typed: CoreOptions<Photo> = {
  widget: photo,
  services: {
    'remove-background': async ({ image }, { signal }) => {
      const blob: Blob = image;
      signal.throwIfAborted();
      // @ts-expect-error: the input has only an image
      image.nothing;
      return { image: blob };
    },
    track: ({ event }) => void event.length,
  },
};
export const annotated: readonly UpmadeWidgetRegistration[] = [typed, checklist];
export const satisfied: readonly UpmadeWidgetRegistration[] = [
  {
    widget: photo,
    services: { 'remove-background': ({ image }) => ({ image: image.slice() }) },
  } satisfies CoreOptions<Photo>,
];

export const wrongInput: CoreOptions<Photo> = {
  widget: photo,
  // @ts-expect-error: the input is an image, not a name
  services: { 'remove-background': async ({ name }: { name: string }) => ({ image: new Blob([name]) }) },
};
export const wrongOutput: CoreOptions<Photo> = {
  widget: photo,
  // @ts-expect-error: the result has to contain an image
  services: { 'remove-background': async () => ({ removed: true }) },
};
export const noFunction: UpmadeWidgetRegistration = {
  widget: photo,
  // @ts-expect-error: a service is a function
  services: { 'remove-background': 'https://api.acme.com' },
};
