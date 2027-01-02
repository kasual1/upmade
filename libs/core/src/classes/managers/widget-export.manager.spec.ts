import { createDefinition, WidgetPeer } from '../../__fixtures__/widget-board';
import { UpmadeDownloadHelper } from '../../helpers/download.helper';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';

jest.mock('../../configs/default-sync.config', () => ({ DEFAULT_SYNC_CONFIG: { providers: [] } }));

describe('UpmadeWidgetExportManager', () => {
  let peer: WidgetPeer;
  let widget: UpmadeWidgetObject;
  let finish: { resolve: (file: File) => void; reject: (error: unknown) => void };
  let runExport: jest.SpyInstance;
  let download: jest.SpyInstance;
  const file = new File(['- Milk'], 'Shopping.txt');

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    download = jest.spyOn(UpmadeDownloadHelper, 'save').mockImplementation(() => undefined);
    const exports = { txt: { title: { en: 'Text', de: 'Textdatei' }, extension: 'txt', mimeType: 'text/plain' } };
    peer = await WidgetPeer.create('me', { widgets: [createDefinition({ exports } as any)] });
    widget = peer.add({ name: 'Shopping' });
    runExport = jest.spyOn(widget.session, 'runExport').mockImplementation(() => new Promise((resolve, reject) => (finish = { resolve, reject })));
  });

  afterEach(() => {
    peer.close();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('downloads the file, and runs one export of a widget at a time', async () => {
    expect(widget.exports).toEqual([{ id: 'txt', title: 'Text' }]);
    const done = widget.downloadExport('txt');
    expect(widget.isExporting).toBe(true);
    await widget.downloadExport('txt');
    expect(runExport.mock.calls).toEqual([['txt']]);

    finish.resolve(file);
    await done;
    expect(download.mock.calls).toEqual([[file, 'Shopping.txt']]);
    expect(widget.isExporting).toBe(false);
    jest.runAllTimers();
    expect(peer.callsOf('emitNotification')).toEqual([]);
  });

  it('tells in the language of the editor when an export takes long and when it fails', async () => {
    peer.core.localizationManager.setLocale('de');
    const done = widget.downloadExport('txt');
    jest.advanceTimersByTime(2000);
    expect(peer.callsOf('emitNotification')).toEqual([[{ type: 'info', message: '„Shopping“ wird exportiert...' }]]);

    finish.reject(new Error('Out of paper'));
    await done;
    expect(peer.callsOf('emitNotification')[1]).toEqual([{ type: 'error', message: expect.stringContaining('„Shopping“ konnte nicht exportiert werden.') }]);
    expect(download).not.toHaveBeenCalled();
    expect(widget.isExporting).toBe(false);
  });

  it('says nothing when the widget was deleted meanwhile', async () => {
    const done = widget.downloadExport('txt');
    peer.core.removeObject(widget);
    finish.reject(new Error('Gone'));
    await done;
    expect(peer.callsOf('emitNotification')).toEqual([]);
  });
});
