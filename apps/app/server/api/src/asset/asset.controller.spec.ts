import { INestApplication, NotFoundException } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { AssetController } from './asset.controller';
import { AssetService, MAX_ASSET_SIZE } from './asset.service';

describe('AssetController', () => {
  let app: INestApplication<App>;
  let session: string;
  let assetService: {
    getPublicUrl: jest.Mock;
    parseMetadata: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(async () => {
    assetService = {
      getPublicUrl: jest.fn(),
      parseMetadata: jest.fn().mockReturnValue({ id: 'asset-1' }),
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
    session = `token=${moduleRef.get(JwtService).sign({ sub: 'user-a' })}`;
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

  it('stores an uploaded file for the signed-in user', async () => {
    assetService.create.mockResolvedValue({ id: 'asset-1' });

    await request(app.getHttpServer())
      .post('/assets')
      .set('Cookie', session)
      .attach('file', Buffer.alloc(MAX_ASSET_SIZE), 'photo.jpg')
      .expect(201);

    expect(assetService.create).toHaveBeenCalledWith(
      'user-a',
      expect.objectContaining({ size: MAX_ASSET_SIZE, mimetype: 'image/jpeg' }),
      { id: 'asset-1' },
    );
  });

  it('answers 413 to a file over the limit, which ends the retries of the client', async () => {
    await request(app.getHttpServer())
      .post('/assets')
      .set('Cookie', session)
      .attach('file', Buffer.alloc(MAX_ASSET_SIZE + 1), 'photo.jpg')
      .expect(413);

    expect(assetService.create).not.toHaveBeenCalled();
  });

  it('still requires a session to upload or delete', async () => {
    await request(app.getHttpServer()).post('/assets').expect(401);
    await request(app.getHttpServer()).delete('/assets/asset-1').expect(401);
    expect(assetService.create).not.toHaveBeenCalled();
    expect(assetService.delete).not.toHaveBeenCalled();
  });
});
