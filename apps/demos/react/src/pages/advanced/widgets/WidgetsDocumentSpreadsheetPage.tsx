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

    await editor.addWidget(documentWidget, { x: -590, y: -230, width: 500, height: 460, data: INVITATION });
    const sheet = await editor.addWidget(spreadsheetWidget, { x: -50, y: -230, width: 640, height: 360 });
    if (!sheet) return;

    await editor.callWidget(sheet, "set_cells", { cells: SHOPPING_LIST });
    await editor.callWidget(sheet, "format_cells", { range: "A1:D1", format: { bold: true, fill: "#e5e7eb" } });
    await editor.callWidget(sheet, "format_cells", { range: "C2:D5", format: { number: "currency:EUR" } });
    await editor.centerAllObjects(false);
  }

  return (
    <div style={hostStyle}>
      <UpmadeEditor
        ref={editorRef}
        editorId="widgets-document-spreadsheet"
        theme="light"
        themes={THEMES}
        widgets={WIDGETS}
        onIsReady={() => void onReady()}
        style={editorStyle}
      />
    </div>
  );
}
