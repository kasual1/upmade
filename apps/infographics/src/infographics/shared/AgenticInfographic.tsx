import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  UpmadeEditor,
  UpmadeWorkspace,
  type HTMLUpmadeEditorElement,
  type UpmadeBaseObject,
  type UpmadeChatBoxAgentItem,
  type UpmadeChatSession,
} from '@upmade/react-editor';
import { WIDGET_THEMES } from './widget-style';

/** What a scene plays on. */
export interface SceneContext {
  editor: HTMLUpmadeEditorElement;
  /** The chat session of the editor, see `createSession`. */
  session: UpmadeChatSession;
  /** Aborted when the infographic goes away. */
  signal: AbortSignal;
}

interface AgenticInfographicProps {
  id: string;
  name: string;
  /** The session that answers the prompts of the chat box, called once. Its tools get the editor from `getEditor`. */
  createSession: (getEditor: () => HTMLUpmadeEditorElement | null) => UpmadeChatSession;
  /** Plays the scene once, when the editor is ready; reload the page to play it again. */
  play: (scene: SceneContext) => Promise<void>;
  /**
   * The agents one can add with "Add agent" above the chat box. A scene waits for the agent of its next prompt to be
   * added. Without any, there is no "Add agent" and the prompts work as the user.
   */
  agents?: UpmadeChatBoxAgentItem[];
  /** The objects that are on the canvas from the start, called once. */
  createObjects?: () => UpmadeBaseObject[];
}

const NO_AGENTS: UpmadeChatBoxAgentItem[] = [];

/** Holds the editor for the tools of the session, which is created before the editor is there. */
function createEditorHandle() {
  let editor: HTMLUpmadeEditorElement | null = null;
  return {
    get: () => editor,
    set: (next: HTMLUpmadeEditorElement) => {
      editor = next;
    },
  };
}

const hostStyle = {
  display: 'block',
  height: '100%',
  // The placeholders of images get the same corners as those of the widgets next to them.
  '--upmade-image-border-radius': '12px',
} as CSSProperties;

/**
 * An editor with a chat box whose prompts a chat session answers. The editor sends the prompts to the session and shows
 * its progress and its agents by itself; the scene only types the prompts and stages what happens around them.
 */
export function AgenticInfographic({ id, name, createSession, play, agents = NO_AGENTS, createObjects }: AgenticInfographicProps) {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [readyEditor] = useState(createEditorHandle);
  const [session] = useState(() => createSession(readyEditor.get));
  const [workspaces] = useState(() => [new UpmadeWorkspace({ id, name, objects: createObjects?.() ?? [] })]);

  // A layout effect cleans up before the editor leaves the page and ends the prompts that still run.
  useLayoutEffect(() => () => abortRef.current?.abort(), []);

  function onReady() {
    const editor = editorRef.current;
    if (!editor || abortRef.current) {
      return;
    }
    const abort = new AbortController();
    abortRef.current = abort;
    readyEditor.set(editor);
    play({ editor, session, signal: abort.signal }).catch(error => {
      if (!abort.signal.aborted) {
        console.error(error);
      }
    });
  }

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        ref={editorRef}
        editorId={`infographic-${id}`}
        themes={WIDGET_THEMES}
        workspaces={workspaces}
        activeWorkspaceId={id}
        chatSession={session}
        chatBoxAgentItems={agents}
        isChatBoxAddAgentVisible={agents.length > 0}
        isWatermarkVisible={false}
        isChatBoxVisible
        isWorkspaceManagerVisible={false}
        isMoreMenuVisible={false}
        isZoomPanelVisible={false}
        style={{ display: 'block', height: '100%' }}
        onIsReady={onReady}
      />
    </div>
  );
}
