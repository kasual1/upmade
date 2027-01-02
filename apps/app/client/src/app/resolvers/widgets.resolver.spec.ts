import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import type { UpmadeWidgetRegistration } from '@upmade/angular-editor';
import { documentWidget } from '@upmade/widget-document';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';
import { ConfigService } from '../services/config.service';
import { widgetsResolver } from './widgets.resolver';

describe('widgetsResolver', () => {
  function resolve(areWidgetsEnabled: boolean): Promise<readonly UpmadeWidgetRegistration[]> {
    TestBed.configureTestingModule({
      providers: [{ provide: ConfigService, useValue: { areWidgetsEnabled: async () => areWidgetsEnabled } }],
    });
    return TestBed.runInInjectionContext(() =>
      widgetsResolver({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    ) as Promise<readonly UpmadeWidgetRegistration[]>;
  }

  it('gives the document and the spreadsheet widget when widgets are on', async () => {
    await expect(resolve(true)).resolves.toEqual([documentWidget, spreadsheetWidget]);
  });

  it('gives no widgets when they are off', async () => {
    await expect(resolve(false)).resolves.toEqual([]);
  });
});
