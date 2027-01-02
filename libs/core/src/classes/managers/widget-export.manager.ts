import { UpmadeDownloadHelper } from '../../helpers/download.helper';
import type { UpmadeNotification } from '../../interfaces/notification.interface';
import type { UpmadeCore } from '../core/core.class';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';

/** How long an export runs, in milliseconds, before a message tells that it does. */
const LONG_EXPORT_TIME = 1_500;

/** Runs the exports that people start in a widget's titlebar or context menu, and downloads their files. */
export class UpmadeWidgetExportManager {
  /** The widgets with a running export, by object ID. */
  private readonly _running = new Set<string>();

  constructor(private readonly _core: UpmadeCore) {}

  /** Whether an export of the widget is running. Each widget runs one at a time. */
  isRunning(widget: UpmadeWidgetObject): boolean {
    return this._running.has(widget.id);
  }

  /** Runs one of the widget's exports and downloads the file. Tells the user if that fails. */
  async download(widget: UpmadeWidgetObject, exportId: string): Promise<void> {
    if (this.isRunning(widget)) {
      return;
    }
    const { title } = widget;
    const timer = setTimeout(() => this.notify('info', 'widget.exporting', title), LONG_EXPORT_TIME);
    this._running.add(widget.id);
    this._core.rerender();
    try {
      const file = await widget.session.runExport(exportId);
      UpmadeDownloadHelper.save(file, file.name);
    } catch (error) {
      // Nobody waits for the file of a widget that was deleted meanwhile.
      if (this._core.store.objects.findById(widget.id)) {
        console.error(`[Upmade] The export "${exportId}" of the widget "${widget.widgetId}" failed:`, error);
        this.notify('error', 'widget.exportFailed', title);
      }
    } finally {
      clearTimeout(timer);
      this._running.delete(widget.id);
      this._core.rerender();
    }
  }

  private notify(type: UpmadeNotification['type'], message: 'widget.exporting' | 'widget.exportFailed', title: string): void {
    this._core.engine.emitNotification({ type, message: this._core.localizationManager.translate(message, { title }) });
  }
}
