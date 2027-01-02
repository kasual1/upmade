import { useRef, useState } from "react";
import {
  type HTMLUpmadeEditorElement,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeIframeObject,
  type UpmadeObjectConfig,
  type UpmadeObjectTitlebarActionEvent,
  type UpmadeObjectTitlebarConfig,
} from "@upmade/react-editor";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { editorStyle, hostStyle } from "../../shared/demo-shared";
import { BUILD_PROMPT, createGenerativeUiTransport } from "./widget-script";

const THEMES = [reactThemeLight, reactThemeDark].map(theme => ({
  ...theme,
  iframe: { borderRadius: "22px", boxShadow: "none" },
  loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: "none" },
}));

const OBJECT_CONFIG: UpmadeObjectConfig = {
  isRotatable: object => !(object instanceof UpmadeIframeObject),
  hasTitlebar: object => object instanceof UpmadeIframeObject,
};

const OBJECT_TITLEBAR: UpmadeObjectTitlebarConfig = {
  right: [
    {
      id: "color",
      type: "menu",
      icon: "palette",
      tooltip: "Color",
      items: [
        { id: "blue", label: "Blue" },
        { id: "pink", label: "Pink" },
        { id: "green", label: "Green" },
        { id: "purple", label: "Purple" },
      ],
    },
  ],
};

export function GenerativeUiTitlebarPage() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  const [session] = useState(() => new UpmadeChatSession({ transport: createGenerativeUiTransport() }));

  async function onTitlebarAction(event: CustomEvent<UpmadeObjectTitlebarActionEvent>) {
    const { elementId, menuItemId, objectId } = event.detail;

    if (elementId !== "color" || !menuItemId) {
      return;
    }

    const ui = await editorRef.current?.getObjectById(objectId);

    if (!ui || ui.isLoading) {
      return;
    }

    void session.send({
      text: `Make it ${menuItemId}`,
      chips: [{ id: objectId, label: ui.name ?? "Generated UI", objectId }],
    });
  }

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        ref={editorRef}
        editorId="generative-ui-titlebar"
        theme="light"
        themes={THEMES}
        objectConfig={OBJECT_CONFIG}
        objectTitlebar={OBJECT_TITLEBAR}
        isPanningEnabled={false}
        isZoomingEnabled={false}
        isChatBoxVisible={true}
        chatSession={session}
        chatBoxValue={BUILD_PROMPT}
        onObjectTitlebarAction={event => void onTitlebarAction(event)}
        style={editorStyle}
      />
    </div>
  );
}
