import { defineWidget } from '@upmade/widget';
import type { Photo } from './src/types';

const asset = {
  type: 'object',
  required: ['$asset'],
  additionalProperties: false,
  properties: { $asset: { type: 'string' } },
};

// In the schemas of a service, a file is an object with its `type` and `size`.
const image = {
  type: 'object',
  required: ['image'],
  properties: {
    image: { type: 'object', required: ['type'], properties: { type: { type: 'string', pattern: '^image/' } } },
  },
};

export const photoWidget = defineWidget<Photo>({
  id: 'acme.photo',
  title: { en: 'Photo', de: 'Foto' },
  description: {
    en: 'A photo whose background can be removed.',
    de: 'Ein Foto, dessen Hintergrund sich entfernen lässt.',
  },
  icon: 'image',
  size: { width: 360, height: 400, minWidth: 200, minHeight: 200 },
  entry: './src/main.ts',

  data: {
    version: 1,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: { name: { type: 'string', maxLength: 200 }, original: asset, cutout: asset },
    },
    initial: {},
  },

  actions: {
    remove_background: {
      description: 'Makes the background of the photo transparent. Fails if there is no photo yet.',
      inputSchema: { type: 'object', additionalProperties: false },
      outputSchema: { type: 'object', required: ['removed'], properties: { removed: { type: 'boolean' } } },
      timeoutMs: 120_000,
    },
  },
  exports: { png: { title: 'PNG', extension: 'png', mimeType: 'image/png' } },
  agents: {
    instructions: 'Only people can add or replace the photo. Use remove_background to cut it out.',
    data: 'read',
  },
  permissions: {
    services: {
      'remove-background': {
        reason: 'Removes the background of a photo.',
        inputSchema: image,
        outputSchema: image,
      },
    },
  },
});
