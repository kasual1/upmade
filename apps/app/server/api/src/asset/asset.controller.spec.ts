import { INestApplication, NotFoundException } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { AssetController } from './asset.controller';
import { AssetService } from './asset.service';

describe('AssetController', () => {
  let app: INestApplication<App>;
  let assetService: {
    getPublicUrl: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(async () => {
    assetService = {
      getPublicUrl: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'secret' })],
      controllers: [AssetController],
      providers: [
        JwtAuthGuard,
        { provide: AssetService, useValue: assetService },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('redirects anyone, without a session, to the asset file', async () => {
    assetService.getPublicUrl.mockResolvedValue(
      'https://assets.example/users/user-a/asset-1',
    );

    const res = await request(app.getHttpServer())
      .get('/assets/asset-1')
      .expect(302);

    expect(res.headers.location).toBe(
      'https://assets.example/users/user-a/asset-1',
    );
    expect(res.headers['cache-control']).toBe('public, max-age=86400');
    expect(assetService.getPublicUrl).toHaveBeenCalledWith('asset-1');
  });

  it('answers 404 for an unknown asset and keeps it out of caches', async () => {
    assetService.getPublicUrl.mockRejectedValue(new NotFoundException());

    const res = await request(app.getHttpServer())
      .get('/assets/missing')
      .expect(404);

    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('still requires a session to upload or delete', async () => {
    await request(app.getHttpServer()).post('/assets').expect(401);
    await request(app.getHttpServer()).delete('/assets/asset-1').expect(401);
    expect(assetService.create).not.toHaveBeenCalled();
    expect(assetService.delete).not.toHaveBeenCalled();
  });
});
