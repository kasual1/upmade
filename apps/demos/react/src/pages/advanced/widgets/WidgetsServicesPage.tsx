import { useMemo, useRef, useState } from "react";
import {
  HttpAssetProvider,
  HTMLUpmadeEditorElement,
  UpmadeEditor,
  type UpmadeWidgetObject,
  type UpmadeWidgetRegistration,
} from "@upmade/react-editor";
import { photoWidget } from "@upmade/widget-photo";
import { InfoPanel, InfoPanelToggle, useInfoPanel } from "../../../components/InfoPanel";
import { Toolbar } from "../../../components/Toolbar";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { contentEditorStyle, contentStyle, hostStyle } from "../../shared/demo-shared";
import { removeBackground } from "./remove-background";

const THEMES = [reactThemeLight, reactThemeDark];
/** Where the board finds its pictures: the photo "mug" is the file mug.webp of this app. */
const ASSET_STORAGE = { providers: [HttpAssetProvider.with({ resolveUrl: (id) => `${encodeURIComponent(id)}.webp`, quiet: true })] };

const describe = (image: Blob) => `${image.type}, ${Math.round(image.size / 1024)} KB`;

export function WidgetsServicesPage() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);
  const infoPanel = useInfoPanel({ hasToolbarToggle: true, showOnMobile: true });
  const [photo, setPhoto] = useState<UpmadeWidgetObject | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const widgets = useMemo<UpmadeWidgetRegistration[]>(
    () => [
      {
        widget: photoWidget,
        services: {
          // Runs in the app, not in the widget. So an API key stays on your side.
          "remove-background": async ({ image }: { image: Blob }, { caller }) => {
            setLog((lines) => [...lines, `remove-background (${caller})`, `← ${describe(image)}`]);
            const cutout = await removeBackground(image);
            setLog((lines) => [...lines, `→ ${describe(cutout)}`]);
            return { image: cutout };
          },
        },
      },
    ],
    [],
  );

  async function onReady() {
    const data = { name: "Mug", original: { $asset: "mug" } };
    setPhoto((await editorRef.current?.addWidget(photoWidget, { x: -170, y: -205, width: 340, height: 340, data })) ?? null);
  }

  async function removePhotoBackground() {
    if (!photo) return;
    await editorRef.current?.callWidget(photo, "remove_background", {});
  }

  return (
    <div style={hostStyle}>
      <Toolbar>
        <button disabled={!photo} onClick={() => void removePhotoBackground()}>
          Remove Background
        </button>
        <InfoPanelToggle panel={infoPanel} />
      </Toolbar>
      <div style={contentStyle}>
        <UpmadeEditor
          ref={editorRef}
          editorId="widgets-services"
          theme="light"
          themes={THEMES}
          widgets={widgets}
          assetStorageConfig={ASSET_STORAGE}
          isPanningEnabled={false}
          isZoomingEnabled={false}
          isMoreMenuVisible={false}
          isWorkspaceManagerVisible={false}
          onIsReady={() => void onReady()}
          style={contentEditorStyle}
        />
        <InfoPanel panel={infoPanel} width="240px">
          <h3>Service Calls</h3>
          {log.length === 0 && <p>Remove the background, and the app logs the call here.</p>}
          <pre style={{ margin: 0, whiteSpace: "pre-wrap" }}>{log.join("\n")}</pre>
        </InfoPanel>
      </div>
    </div>
  );
}
