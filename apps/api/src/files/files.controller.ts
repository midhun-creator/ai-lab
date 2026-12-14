import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { FilePurposeSchema } from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import { CurrentUser, ReqMeta, type RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { FilesService } from './files.service.js';

const uuid = new ParseUUIDPipe({ version: '7' });

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  /**
   * Upload one PDF. The body is the raw file (`Content-Type: application/pdf`) and the
   * original name goes in `X-File-Name` (URL-encoded). Returns the file's id, which the
   * assignment or submission request then refers to.
   */
  @Post()
  @HttpCode(201)
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  upload(
    @CurrentUser() p: Principal,
    @Query('purpose') purpose: string,
    @Headers('x-file-name') name: string | undefined,
    @Body() body: unknown,
    @ReqMeta() meta: RequestMeta,
  ) {
    const parsed = FilePurposeSchema.safeParse(purpose);
    if (!parsed.success)
      throw AppError.validation([
        { path: 'purpose', code: 'invalid', message: 'Unknown purpose.' },
      ]);
    return this.files.uploadPdf(p, parsed.data, name, body, meta);
  }

  /** The PDF itself, shown inline. Only for people allowed to see it. */
  @Get(':id')
  async download(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    const { file, body } = await this.files.read(p, id);
    const ascii = file.filename.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    return new StreamableFile(body, {
      type: 'application/pdf',
      length: body.length,
      disposition: `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }
}
