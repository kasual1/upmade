import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';

const CACHE_KEY = 'upmade_public_config';

describe('ConfigService', () => {
  let http: HttpTestingController;
  let config: ConfigService;

  beforeEach(() => {
    localStorage.removeItem(CACHE_KEY);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    config = TestBed.inject(ConfigService);
  });

  afterEach(() => {
    localStorage.removeItem(CACHE_KEY);
    http.verify();
  });

  function request() {
    return http.expectOne(`${window.location.origin}/api/config`);
  }

  it('turns the widgets on when the API says so', async () => {
    const enabled = config.areWidgetsEnabled();
    request().flush({ chatEnabled: false, widgetsEnabled: true });

    await expect(enabled).resolves.toBe(true);
  });

  it('keeps the widgets off when the API does not mention them', async () => {
    const enabled = config.areWidgetsEnabled();
    request().flush({ chatEnabled: true });

    await expect(enabled).resolves.toBe(false);
  });

  it('asks the API once for all settings', async () => {
    const settings = Promise.all([config.isChatEnabled(), config.areWidgetsEnabled()]);
    request().flush({ chatEnabled: true, widgetsEnabled: true });

    await expect(settings).resolves.toEqual([true, true]);
  });

  it('uses the last known settings when the API cannot be reached', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ widgetsEnabled: true }));
    const enabled = config.areWidgetsEnabled();
    request().error(new ProgressEvent('error'));

    await expect(enabled).resolves.toBe(true);
  });

  it('keeps the widgets off when the API cannot be reached and nothing is known', async () => {
    const enabled = config.areWidgetsEnabled();
    request().error(new ProgressEvent('error'));

    await expect(enabled).resolves.toBe(false);
  });
});
