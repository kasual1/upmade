import { useState, type ChangeEvent } from "react";
import {
  createScriptedTransport,
  UpmadeChatSession,
  UpmadeEditor,
  type UpmadeChatMessage,
  type UpmadeChatRequest,
  type UpmadeChatTransport,
} from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { contentEditorStyle, contentStyle, hostStyle, toolbarStyle } from "../../shared/demo-shared";
import { answerInstructionsPrompt, SUGGESTED_PROMPT } from "./instructions-script";
import "./AiIntegrationInstructionsPage.css";

/** The design systems to pick from, as the `instructions` the model gets. */
const DESIGN_SYSTEMS = {
  Blue: "Build every widget with our design system: background #d7eeff, text color #0a0a0a, accent color #6fc3ff, text on accent #0a0a0a, corners 28px, font system-ui.",
  Pink: "Build every widget with our design system: background #ffd5ea, text color #0a0a0a, accent color #ff6ab5, text on accent #0a0a0a, corners 12px, font system-ui.",
  Mono: "Build every widget with our design system: background #f4f4f2, text color #0a0a0a, accent color #0a0a0a, text on accent #ffffff, corners 0px, font monospace.",
};

type DesignSystemName = keyof typeof DESIGN_SYSTEMS;

const DESIGN_SYSTEM_NAMES = Object.keys(DESIGN_SYSTEMS) as DesignSystemName[];

// Widgets without a frame of their own: the design system decides on the corners.
const THEMES = [reactThemeLight, reactThemeDark].map(theme => ({ ...theme, iframe: { borderRadius: "0px", boxShadow: "none" } }));

function createSession(transport: UpmadeChatTransport, name: DesignSystemName, messages: readonly UpmadeChatMessage[] = []) {
  return new UpmadeChatSession({ transport, instructions: DESIGN_SYSTEMS[name], messages: [...messages] });
}

export function AiIntegrationInstructionsPage() {
  const [designSystem, setDesignSystem] = useState<DesignSystemName>("Blue");
  const [lastRequest, setLastRequest] = useState<UpmadeChatRequest | null>(null);

  const [transport] = useState<UpmadeChatTransport>(() => {
    const scripted = createScriptedTransport(answerInstructionsPrompt, {
      delayMs: 400,
      stream: { chunkSize: 40, chunkDelayMs: 12 },
    });
    const recorded: UpmadeChatTransport = (request, options) => {
      setLastRequest(request);
      return scripted(request, options);
    };
    return recorded;
  });

  const [session, setSession] = useState(() => createSession(transport, designSystem));

  function changeDesignSystem(event: ChangeEvent<HTMLSelectElement>) {
    const name = event.target.value as DesignSystemName;
    setDesignSystem(name);

    // Instructions are fixed for a session's lifetime: a new session takes over the conversation.
    const newSession = createSession(transport, name, session.messages);
    session.stop();
    setSession(newSession);
  }

  return (
    <div style={hostStyle}>
      <div className="instructions-toolbar" style={toolbarStyle}>
        <label>
          <span>Design system</span>
          <select value={designSystem} onChange={changeDesignSystem}>
            {DESIGN_SYSTEM_NAMES.map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div style={contentStyle}>
        <UpmadeEditor
          editorId="ai-integration-instructions"
          theme="light"
          themes={THEMES}
          isPanningEnabled={false}
          isZoomingEnabled={false}
          isChatBoxVisible={true}
          chatSession={session}
          chatBoxValue={SUGGESTED_PROMPT}
          style={contentEditorStyle}
        />
        <aside className="instructions-request" aria-label="What your server gets">
          <h2>What your server gets</h2>
          <p className="hint">With every request, next to the messages and tools.</p>
          {lastRequest ? (
            <>
              <h3>instructions</h3>
              <pre>{lastRequest.instructions}</pre>
            </>
          ) : (
            <p className="hint">Send a prompt to see the newest request.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
