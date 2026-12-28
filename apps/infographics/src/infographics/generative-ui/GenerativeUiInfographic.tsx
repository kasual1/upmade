import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  UpmadeEditor,
  UpmadeWorkspace,
  type HTMLUpmadeEditorElement,
  type UpmadeBaseObject,
  type UpmadeChatBoxChip,
  type UpmadeChatContextConfig,
  type UpmadeIframeObject,
  type UpmadeObjectConfig,
  type UpmadeObjectTitlebarConfig,
} from '@upmade/react-editor';
import { cameraFor, type Box } from '../shared/stage';
import { WIDGET_THEMES } from '../shared/widget-style';
import { createGenerativeUiSession } from './generative-ui-session';
import { MUSIC_PLAYER_BOX, createMusicPlayer } from './music-player';

const WORKSPACE_ID = 'generative-ui';

/**
 * Pointing into an inline SVG icon picks the whole icon instead of one of its paths, and an icon inside a button or
 * link picks the button or link.
 */
const PICKABLE_SELECTOR = ':not(svg *):not(button svg):not(a svg)';

const hostStyle = {
  position: 'relative',
  display: 'block',
  height: '100%',
  // Pages resize from their corners like frames in a design tool, without the white corner squares.
  '--upmade-selection-resize-handle-visibility': 'hidden',
} as CSSProperties;

/** Pages are iframe objects. */
function isPage(object: UpmadeBaseObject): object is UpmadeIframeObject {
  return object.__class__ === 'UpmadeIframeObject';
}

/** Pages get a titlebar and keep their orientation. Only pages get a chat box chip. */
const objectConfig: UpmadeObjectConfig = {
  hasTitlebar: isPage,
  isRotatable: false,
  isReferenceable: isPage,
};

/** The titlebar shows the page's name, which users can rename by clicking it while the page is selected. */
const objectTitlebar: UpmadeObjectTitlebarConfig = {
  left: [{ id: 'title', type: 'title', isEditable: true }],
};

/**
 * The chips above the chat box name what the next prompt changes: the selected page, or each element picked in it.
 * The editor adds them and sends them with the prompt; this only names the page and tells the user how to pick elements.
 */
const chatContext: UpmadeChatContextConfig = {
  chip: ({ object, source, isPicking }) => ({
    label: isPage(object) ? object.name || object.title : undefined,
    icon: 'cursor',
    hint: source === 'selection' && isPicking ? 'Click an element to pick it, Shift-click for more' : undefined,
  }),
};

function warn(message: string) {
  return (error: unknown) => console.warn(message, error);
}

/** Moves the view to a page, with room for its titlebar and the chat box. */
async function showPage(editor: HTMLUpmadeEditorElement, box: Box) {
  const { x, y, zoom } = cameraFor(box, await editor.getViewport());
  await editor.setViewport(x, y, zoom);
}

/** The ID of the object that a tool call created, from the JSON result the model gets. */
function createdObjectId(output: string): string | undefined {
  try {
    return (JSON.parse(output) as { objectIds?: string[] }).objectIds?.[0];
  } catch {
    return undefined;
  }
}

/** The picked elements stay picked after a prompt, so the user can keep refining them, except those that are gone. */
async function dropGoneElements(editor: HTMLUpmadeEditorElement) {
  const gone: string[] = [];
  for (const { id, objectId, selector } of await editor.getChatReferences()) {
    if (objectId && selector) {
      // Rejects when the page can't be asked right now: then its elements keep their chips.
      const found = await editor.queryObjectElements(objectId, selector, 1).catch(() => null);
      if (found?.length === 0) {
        gone.push(id);
      }
    }
  }
  if (gone.length > 0) {
    await editor.removeChatReferences(gone);
  }
}

/**
 * Generative UI with the chat box: a prompt adds a page, and selecting a page lets the user pick one of its elements by
 * hovering over it and clicking. The next prompt then changes the selected page, or just the picked element.
 */
export function GenerativeUiInfographic() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  /** The selected page, which picks elements. Not state: only the event handlers read it. */
  const pageIdRef = useRef<string | null>(null);
  const [session] = useState(createGenerativeUiSession);
  const [workspaces] = useState(() => [
    new UpmadeWorkspace({ id: WORKSPACE_ID, name: 'Generative UI', objects: [createMusicPlayer()] }),
  ]);

  useEffect(
    () =>
      session.on('end', ({ status, error }) => {
        // The chat box shows the progress of a prompt, but not why it failed.
        if (status === 'error') {
          const message = error instanceof Error ? error.message : 'The request failed.';
          void editorRef.current?.triggerNotification({ type: 'error', message });
        }
        if (editorRef.current) {
          dropGoneElements(editorRef.current).catch(warn('Could not refresh the picked elements.'));
        }
      }),
    [session],
  );

  // A new page comes into view as soon as Claude has written it.
  useEffect(
    () =>
      session.on('tool-call', async ({ name, state, result }) => {
        const pageId = name === 'create_iframe' && state === 'done' && result ? createdObjectId(result.output) : undefined;
        const editor = editorRef.current;
        const page = pageId && (await editor?.getObjectById(pageId));
        if (editor && page) {
          await showPage(editor, page.boundingBox).catch(warn('Could not show the new page.'));
        }
      }),
    [session],
  );

  async function onReady() {
    if (editorRef.current) {
      await showPage(editorRef.current, MUSIC_PLAYER_BOX);
    }
  }

  /** On a selected page, hovering highlights the element that a click would pick. */
  async function onSelectionChange(objects: UpmadeBaseObject[]) {
    const pageId = objects.length === 1 && isPage(objects[0]) ? objects[0].id : null;
    const previousId = pageIdRef.current;
    if (pageId === previousId) {
      return;
    }
    pageIdRef.current = pageId;
    const editor = editorRef.current;
    if (previousId) {
      // Rejects when the page was deleted, which removed its picking and highlights anyway.
      await editor?.setObjectElementPicking(previousId, false).catch(() => undefined);
      await editor?.clearObjectElementHighlights(previousId).catch(() => undefined);
    }
    if (pageId) {
      await editor
        ?.setObjectElementPicking(pageId, true, { selector: PICKABLE_SELECTOR })
        .catch(warn('Could not start picking elements.'));
    }
  }

  /** Highlights the elements that have a chip in their page; each call replaces the page's previous highlights. */
  async function onReferencesChange(chips: UpmadeChatBoxChip[]) {
    const pageId = pageIdRef.current;
    if (!pageId) {
      return;
    }
    const highlights = chips.flatMap(({ objectId, selector, detail, label }) =>
      objectId === pageId && selector ? [{ selector, label: detail ?? label }] : [],
    );
    await editorRef.current
      ?.highlightObjectElements(pageId, highlights)
      .catch(warn('Could not highlight the picked elements.'));
  }

  /** Closing a page's chip deselects the page, so that the next prompt adds a new one. */
  function onReferenceRemove(event: CustomEvent<UpmadeChatBoxChip>) {
    if (event.detail.source === 'selection') {
      event.preventDefault();
      void editorRef.current?.clearSelection();
    }
  }

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        ref={editorRef}
        editorId="infographic-generative-ui"
        themes={WIDGET_THEMES}
        workspaces={workspaces}
        activeWorkspaceId={WORKSPACE_ID}
        isWatermarkVisible={false}
        objectConfig={objectConfig}
        objectTitlebar={objectTitlebar}
        isChatBoxVisible
        chatSession={session}
        chatContext={chatContext}
        isSelectionReferenced
        isWorkspaceManagerVisible={false}
        style={{ display: 'block', height: '100%' }}
        onIsReady={() => void onReady()}
        onObjectsSelectionChange={event => void onSelectionChange(event.detail)}
        onChatReferencesChange={event => void onReferencesChange(event.detail.chips)}
        onChatReferenceRemove={onReferenceRemove}
      />
    </div>
  );
}
