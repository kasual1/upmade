import { useState } from "react";
import { UpmadeChatSession, UpmadeEditor, UpmadeIframeObject, type UpmadeObjectConfig } from "@upmade/react-editor";
import { ChatTranscript } from "../../../components/ChatTranscript";
import { InfoPanel } from "../../../components/InfoPanel";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { contentEditorStyle, contentStyle, hostStyle } from "../../shared/demo-shared";
import { BUILD_PROMPT, createGenerativeUiTransport } from "./widget-script";

const THEMES = [reactThemeLight, reactThemeDark].map(theme => ({
  ...theme,
  iframe: { borderRadius: "22px", boxShadow: "none" },
  loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: "none" },
}));

const OBJECT_CONFIG: UpmadeObjectConfig = {
  isRotatable: object => !(object instanceof UpmadeIframeObject),
};

export function GenerativeUiBuildPage() {
  const [session] = useState(() => new UpmadeChatSession({ transport: createGenerativeUiTransport() }));

  return (
    <div style={hostStyle}>
      <div style={contentStyle}>
        <UpmadeEditor
          editorId="generative-ui-build"
          theme="light"
          themes={THEMES}
          objectConfig={OBJECT_CONFIG}
          isPanningEnabled={false}
          isZoomingEnabled={false}
          isChatBoxVisible={true}
          chatSession={session}
          chatBoxValue={BUILD_PROMPT}
          style={contentEditorStyle}
        />
        <InfoPanel width="260px" bodyPadding="0" contentColumn>
          <ChatTranscript session={session} />
        </InfoPanel>
      </div>
    </div>
  );
}
