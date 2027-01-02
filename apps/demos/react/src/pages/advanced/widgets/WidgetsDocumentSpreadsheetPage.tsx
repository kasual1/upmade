import { useRef } from "react";
import { HTMLUpmadeEditorElement, UpmadeEditor } from "@upmade/react-editor";
import { documentWidget } from "@upmade/widget-document";
import { spreadsheetWidget } from "@upmade/widget-spreadsheet";
import { reactThemeDark } from "../../../const/react-theme-dark";
import { reactThemeLight } from "../../../const/react-theme-light";
import { editorStyle, hostStyle } from "../../shared/demo-shared";
import { INVITATION, SHOPPING_LIST } from "./widgets-content";

const THEMES = [reactThemeLight, reactThemeDark];
const WIDGETS = [documentWidget, spreadsheetWidget];

export function WidgetsDocumentSpreadsheetPage() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);

  async function onReady() {
    const editor = editorRef.current;
    if (!editor) return;

    // Next to each other, or below each other on phones.
    const isNarrow = (await editor.getViewport()).width < 600;
    const [documentPlace, sheetPlace] = isNarrow
      ? [{ x: 0, y: 0, width: 436, height: 300 }, { x: 0, y: 360, width: 436, height: 240 }]
      : [{ x: 0, y: 0, width: 370, height: 400 }, { x: 400, y: 0, width: 436, height: 280 }];

    await editor.addWidget(documentWidget, { ...documentPlace, data: INVITATION });
    const sheet = await editor.addWidget(spreadsheetWidget, sheetPlace);
    if (!sheet) return;

    await editor.callWidget(sheet, "set_cells", { cells: SHOPPING_LIST });
    await editor.callWidget(sheet, "format_cells", { range: "A1:D1", format: { bold: true, border: "bottom" } });
    await editor.callWidget(sheet, "format_cells", { range: "C2:D5", format: { number: "currency:EUR" } });
    // On phones, the toolbar needs some room below.
    await (isNarrow ? editor.setViewport(218, 348, 0.69) : editor.centerAllObjects(false));
  }

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        ref={editorRef}
        editorId="widgets-document-spreadsheet"
        theme="light"
        themes={THEMES}
        widgets={WIDGETS}
        isPanningEnabled={false}
        isZoomingEnabled={false}
        isMoreMenuVisible={false}
        isWorkspaceManagerVisible={false}
        onIsReady={() => void onReady()}
        style={editorStyle}
      />
    </div>
  );
}
