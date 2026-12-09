import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import 'multer';
import { Asset } from './asset.entity';
import { R2Service } from './r2.service';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const DEFAULT_MAX_SIZE = 10 * 1024 * 1024; // 10 MB

/** Ids of assets created by current clients: the hex SHA-256 of their bytes. */
const CONTENT_HASH_ID = /^[0-9a-f]{64}$/;

/** Whether a failed insert broke a unique constraint (Postgres error 23505). */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: unknown; driverError?: { code?: unknown } } | null;
  return e?.driverError?.code === '23505' || e?.code === '23505';
}

export interface AssetMetadataInput {
  id?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  filename?: string;
}

export interface AssetUploadResult {
  id: string;
  url: string;
}

@Injectable()
export class AssetService {
  private readonly maxSize: number;

  constructor(
    @InjectRepository(Asset)
    private readonly assetRepository: Repository<Asset>,
    private readonly r2: R2Service,
    private readonly config: ConfigService,
  ) {
    const configured = Number(this.config.get<string>('ASSET_MAX_SIZE_BYTES'));
    this.maxSize =
      Number.isFinite(configured) && configured > 0
        ? configured
        : DEFAULT_MAX_SIZE;
  }

  get maxSizeBytes(): number {
    return this.maxSize;
  }

  parseMetadata(raw: string | undefined): AssetMetadataInput {
    if (!raw) {
      return {};
    }
    try {
      const parsed = JSON.parse(raw) as AssetMetadataInput;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      throw new BadRequestException('Invalid metadata JSON');
    }
  }

  async create(
    userId: string,
    file: Express.Multer.File,
    metadata: AssetMetadataInput,
  ): Promise<AssetUploadResult> {
    if (!file) {
      throw new BadRequestException('Missing file');
    }

    const mimeType = metadata.mimeType || file.mimetype;
    if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new UnsupportedMediaTypeException(
        `Unsupported mime type: ${mimeType ?? 'unknown'}`,
      );
    }

    if (file.size > this.maxSize) {
      throw new PayloadTooLargeException(
        `Asset exceeds max size of ${this.maxSize} bytes`,
      );
    }

    const id = this.sanitizeId(metadata.id) ?? randomUUID();

    // Collaborators see an asset's id before its upload completes. A content-hash id only accepts
    // its own bytes, so none of them can upload other bytes under it first.
    if (
      CONTENT_HASH_ID.test(id) &&
      createHash('sha256').update(file.buffer).digest('hex') !== id
    ) {
      throw new UnprocessableEntityException(
        'Asset id does not match the SHA-256 of the file',
      );
    }

    // Asset ids are global and the first upload of an id owns it. Uploading the id again (a retry
    // after a lost response, the re-import of a portable export, or the same image added again,
    // possibly by another user) returns the stored asset unchanged, so nobody can replace someone
    // else's image by reusing its id: GET /assets/:id serves whatever this record points to.
    // Random (UUID) ids of older assets can still be claimed by whoever uploads them first.
    const existing = await this.assetRepository.findOneBy({ id });
    if (existing) {
      return { id, url: this.r2.publicUrl(existing.storageKey) };
    }

    const storageKey = `users/${userId}/${id}`;
    await this.r2.putObject(storageKey, file.buffer, mimeType);

    const asset = this.assetRepository.create({
      id,
      userId,
      mimeType,
      size: file.size,
      width: this.toIntOrNull(metadata.width),
      height: this.toIntOrNull(metadata.height),
      filename: metadata.filename ?? file.originalname ?? null,
      storageKey,
    });
    try {
      await this.assetRepository.insert(asset);
    } catch (err) {
      // A concurrent upload of the same id got there first: keep its record.
      const winner = isUniqueViolation(err)
        ? await this.assetRepository.findOneBy({ id })
        : null;
      if (!winner) throw err;
      if (winner.storageKey !== storageKey) {
        await this.r2.deleteObject(storageKey).catch(() => undefined);
      }
      return { id, url: this.r2.publicUrl(winner.storageKey) };
    }

    return { id, url: this.r2.publicUrl(storageKey) };
  }

  /**
   * The public URL of an asset's file, whoever uploaded it. Files are stored under their
   * uploader's id, which other viewers don't know, so clients load assets by id via
   * GET /assets/:id, which redirects here.
   */
  async getPublicUrl(id: string): Promise<string> {
    const safeId = this.sanitizeId(id);
    if (!safeId) {
      throw new NotFoundException();
    }
    const asset = await this.assetRepository.findOneBy({ id: safeId });
    if (!asset) {
      throw new NotFoundException();
    }
    return this.r2.publicUrl(asset.storageKey);
  }

  async delete(userId: string, id: string): Promise<void> {
    const asset = await this.assetRepository.findOneBy({ id });
    if (!asset) {
      throw new NotFoundException();
    }
    if (asset.userId !== userId) {
      throw new ForbiddenException();
    }

    await this.r2.deleteObject(asset.storageKey);
    await this.assetRepository.delete({ id });
  }

  private sanitizeId(id: string | undefined): string | null {
    if (!id) return null;
    // Allow only safe characters used as object key segments.
    return /^[A-Za-z0-9._-]{1,128}$/.test(id) ? id : null;
  }

  private toIntOrNull(value: unknown): number | null {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  }
}
