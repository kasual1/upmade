import { UpmadeDownloadHelper } from './download.helper';

describe('UpmadeDownloadHelper', () => {
  it.each([
    ['Trip: 1/2.pdf', 'Trip- 1-2.pdf'],
    ['../../etc/passwd', '-..-etc-passwd'],
    ['.htaccess', 'file.htaccess'],
    ['report.pdf. ', 'report.pdf'],
    ['Notes . .txt', 'Notes.txt'],
    ['gpj.\u202Eexe', 'gpj.-exe'],
    ['a\u0000b\nc', 'a-b-c'],
    ['', 'file'],
    ['Zusammenfassung für Übermorgen 😀.csv', 'Zusammenfassung für Übermorgen 😀.csv'],
  ])('turns %j into an allowed file name', (name, expected) => {
    expect(UpmadeDownloadHelper.toFileName(name)).toBe(expected);
  });

  it('cuts a long name but keeps its extension', () => {
    expect(UpmadeDownloadHelper.toFileName(`${'長'.repeat(300)}.xlsx`)).toBe(`${'長'.repeat(80)}.xlsx`);
  });
});
