import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { EditorPage } from "./pages/e2e/EditorPage";
import { EditorHocuspocusPage } from "./pages/e2e/EditorHocuspocusPage";
import { MultiEditorPage } from "./pages/e2e/MultiEditorPage";
import { OfficialWidgetsPage } from "./pages/e2e/OfficialWidgetsPage";
import { WidgetAgentsPage } from "./pages/e2e/WidgetAgentsPage";
import { WidgetAssetsPage } from "./pages/e2e/WidgetAssetsPage";
import { WidgetsPage } from "./pages/e2e/WidgetsPage";
import { WrappedEditorPage } from "./pages/e2e/WrappedEditorPage";

function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/e2e/editor" replace />} />
        <Route path="/e2e/editor" element={<EditorPage />} />
        <Route path="/e2e/editor-hocuspocus" element={<EditorHocuspocusPage />} />
        <Route path="/e2e/multi-editor" element={<MultiEditorPage />} />
        <Route path="/e2e/official-widgets" element={<OfficialWidgetsPage />} />
        <Route path="/e2e/widget-assets" element={<WidgetAssetsPage />} />
        <Route path="/e2e/widgets" element={<WidgetsPage />} />
        <Route path="/e2e/widget-agents" element={<WidgetAgentsPage />} />
        <Route path="/e2e/wrapped-editor" element={<WrappedEditorPage />} />
        <Route path="*" element={<Navigate to="/e2e/editor" replace />} />
      </Routes>
    </HashRouter>
  );
}

export default App;
