import {
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { Asset } from './asset.entity';
import { AssetService, MAX_ASSET_SIZE } from './asset.service';
import type { R2Service } from './r2.service';

const file = {
  buffer: Buffer.from('png-bytes'),
  size: 9,
  mimetype: 'image/png',
  originalname: 'photo.png',
} as Express.Multer.File;

describe('AssetService', () => {
  let repository: {
    findOneBy: jest.Mock;
    create: jest.Mock;
    insert: jest.Mock;
  };
  let r2: {
    putObject: jest.Mock;
    deleteObject: jest.Mock;
    publicUrl: jest.Mock;
  };
  let service: AssetService;

  beforeEach(() => {
    repository = {
      findOneBy: jest.fn().mockResolvedValue(null),
      create: jest.fn((values: Partial<Asset>) => ({ ...values })),
      insert: jest.fn().mockResolvedValue(undefined),
    };
    r2 = {
      putObject: jest.fn().mockResolvedValue(undefined),
      deleteObject: jest.fn().mockResolvedValue(undefined),
      publicUrl: jest.fn((key: string) => `https://assets.example/${key}`),
    };
    const config = { get: () => undefined } as unknown as ConfigService;
    service = new AssetService(
      repository as unknown as Repository<Asset>,
      r2 as unknown as R2Service,
      config,
    );
  });

  describe('create', () => {
    it('stores a new asset under its uploader', async () => {
      const result = await service.create('user-a', file, {
        id: 'asset-1',
        mimeType: 'image/png',
      });

      expect(r2.putObject).toHaveBeenCalledWith(
        'users/user-a/asset-1',
        file.buffer,
        'image/png',
      );
      expect(repository.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'asset-1',
          userId: 'user-a',
          storageKey: 'users/user-a/asset-1',
        }),
      );
      expect(result).toEqual({
        id: 'asset-1',
        url: 'https://assets.example/users/user-a/asset-1',
      });
    });

    it('returns an existing asset unchanged instead of replacing it', async () => {
      repository.findOneBy.mockResolvedValue({
        id: 'asset-1',
        userId: 'user-a',
        storageKey: 'users/user-a/asset-1',
      });

      const result = await service.create('user-b', file, {
        id: 'asset-1',
        mimeType: 'image/png',
      });

      expect(r2.putObject).not.toHaveBeenCalled();
      expect(repository.insert).not.toHaveBeenCalled();
      expect(result).toEqual({
        id: 'asset-1',
        url: 'https://assets.example/users/user-a/asset-1',
      });
    });

    it('keeps the record of a concurrent upload that won the race', async () => {
      repository.findOneBy.mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 'asset-1',
        userId: 'user-a',
        storageKey: 'users/user-a/asset-1',
      });
      repository.insert.mockRejectedValue(
        Object.assign(new Error('duplicate key'), {
          driverError: { code: '23505' },
        }),
      );

      const result = await service.create('user-b', file, {
        id: 'asset-1',
        mimeType: 'image/png',
      });

      expect(r2.deleteObject).toHaveBeenCalledWith('users/user-b/asset-1');
      expect(result.url).toBe('https://assets.example/users/user-a/asset-1');
    });

    it.each(['image/svg+xml', 'image/avif', 'image/apng', 'image/bmp'])(
      'stores images of type %s',
      async (mimeType) => {
        await service.create('user-a', file, { id: 'asset-1', mimeType });

        expect(r2.putObject).toHaveBeenCalledWith(
          'users/user-a/asset-1',
          file.buffer,
          mimeType,
        );
      },
    );

    it.each(['application/pdf', 'text/html', 'application/octet-stream'])(
      'refuses files of type %s',
      async (mimeType) => {
        await expect(
          service.create('user-a', file, { id: 'asset-1', mimeType }),
        ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
        expect(r2.putObject).not.toHaveBeenCalled();
      },
    );

    it('stores photos up to the limit for widget files and refuses larger ones', async () => {
      const photo = (size: number) => ({ ...file, size });

      await service.create('user-a', photo(MAX_ASSET_SIZE), { id: 'photo-1' });
      expect(r2.putObject).toHaveBeenCalledTimes(1);

      await expect(
        service.create('user-a', photo(MAX_ASSET_SIZE + 1), { id: 'photo-2' }),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);
      expect(r2.putObject).toHaveBeenCalledTimes(1);
    });

    it('rethrows other database errors', async () => {
      repository.insert.mockRejectedValue(new Error('connection lost'));

      await expect(
        service.create('user-a', file, {
          id: 'asset-1',
          mimeType: 'image/png',
        }),
      ).rejects.toThrow('connection lost');
    });
  });

  describe('getPublicUrl', () => {
    it("returns the uploader's file for any viewer", async () => {
      repository.findOneBy.mockResolvedValue({
        id: 'asset-1',
        userId: 'user-a',
        storageKey: 'users/user-a/asset-1',
      });

      await expect(service.getPublicUrl('asset-1')).resolves.toBe(
        'https://assets.example/users/user-a/asset-1',
      );
      expect(repository.findOneBy).toHaveBeenCalledWith({ id: 'asset-1' });
    });

    it('throws NotFound for an unknown asset', async () => {
      await expect(service.getPublicUrl('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('throws NotFound for an invalid id without querying', async () => {
      await expect(service.getPublicUrl('../etc')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repository.findOneBy).not.toHaveBeenCalled();
    });
  });
});
