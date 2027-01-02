/* eslint-disable @typescript-eslint/no-unsafe-return */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import 'multer';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { AssetService, MAX_ASSET_SIZE } from './asset.service';

interface JwtPayload {
  sub: string;
  email: string;
}

@Controller('assets')
export class AssetController {
  constructor(private readonly assetService: AssetService) {}

  /**
   * Redirects to the asset's file in R2, whoever uploaded it. Public, like the files themselves:
   * guests see the images of workspaces shared with them too.
   */
  @Get(':id')
  async redirect(@Param('id') id: string, @Res() res: Response): Promise<void> {
    // A missing asset may still be on its way (a collaborator's upload in flight): never cache the 404.
    res.setHeader('Cache-Control', 'no-store');
    const url = await this.assetService.getPublicUrl(id);
    // An id keeps pointing to the same file: uploads never replace an existing asset.
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.redirect(302, url);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_ASSET_SIZE },
    }),
  )
  upload(
    @Req() req: Request & { user: JwtPayload },
    @UploadedFile() file: Express.Multer.File,
    @Body('metadata') metadata: string | undefined,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call
    const parsed = this.assetService.parseMetadata(metadata);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    return this.assetService.create(req.user.sub, file, parsed);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  async remove(
    @Req() req: Request & { user: JwtPayload },
    @Param('id') id: string,
  ): Promise<void> {
    await this.assetService.delete(req.user.sub, id);
  }
}
