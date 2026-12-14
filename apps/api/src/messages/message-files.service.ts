import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  MAX_MESSAGE_FILE_BYTES,
  MESSAGE_FILE_TYPES,
  type MessageAttachment,
  type MessageFileType,
} from '@ailab/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { type Me, MessagingAccess } from './messaging-access.js';
import { attachmentOf } from './messages.service.js';

const EXT: Record<MessageFileType, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** The first bytes each type must start with: the claimed type alone is not trusted. */
function looksLike(type: MessageFileType, b: Buffer): boolean {
  const hex = b.subarray(0, 12).toString('hex');
  switch (type) {
    case 'application/pdf':
      return b.subarray(0, 5).toString('latin1') === '%PDF-';
    case 'image/png':
      return hex.startsWith('89504e470d0a1a0a');
    case 'image/jpeg':
      return hex.startsWith('ffd8ff');
    case 'image/gif':
      return b.subarray(0, 4).toString('latin1') === 'GIF8';
    case 'image/webp':
      return (
        b.subarray(0, 4).toString('latin1') === 'RIFF' &&
        b.subarray(8, 12).toString('latin1') === 'WEBP'
      );
  }
}

function cleanName(raw: string | undefined, ext: string): string {
  let name = (raw ?? '').trim();
  try {
    name = decodeURIComponent(name);
  } catch {
    /* keep raw */
  }
  name = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\p{Cc}"<>|?*:]/gu, '')
    .trim()
    .slice(0, 120);
  if (!name) name = `attachment.${ext}`;
  if (!name.toLowerCase().endsWith(`.${ext}`) && !(ext === 'jpg' && /\.jpe?g$/i.test(name)))
    name = `${name.replace(/\.+$/, '')}.${ext}`;
  return name;
}

/**
 * Chat attachments: PDFs and pictures. Stored privately like every other file, and handed
 * back only to the uploader and to people who can see the conversation the file was sent in.
 */
@Injectable()
export class MessageFilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly access: MessagingAccess,
  ) {}

  async upload(
    me: Me,
    contentType: string | undefined,
    rawName: string | undefined,
    body: unknown,
  ): Promise<MessageAttachment> {
    const type = (contentType ?? '').split(';')[0]!.trim().toLowerCase() as MessageFileType;
    if (!MESSAGE_FILE_TYPES.includes(type))
      throw AppError.validation(
        [{ path: 'file', code: 'invalid_type', message: 'Attach a PDF or a picture.' }],
        'Attach a PDF or a picture.',
      );
    if (!Buffer.isBuffer(body) || body.length === 0)
      throw new AppError(ErrorCode.BAD_REQUEST, 'Choose a file to attach.');
    if (body.length > MAX_MESSAGE_FILE_BYTES)
      throw new AppError(ErrorCode.PAYLOAD_TOO_LARGE, 'Attachments can be up to 10 MB.');
    if (!looksLike(type, body))
      throw AppError.validation(
        [{ path: 'file', code: 'invalid_type', message: 'This file isn’t what it says it is.' }],
        'This file isn’t what it says it is.',
      );
    const ext = EXT[type];
    const key = `message/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`;
    await this.storage.put(key, body, type);
    const file = await this.prisma.storedFile.create({
      data: {
        purpose: 'MESSAGE',
        storageKey: key,
        filename: cleanName(rawName, ext),
        contentType: type,
        sizeBytes: body.length,
        sha256: createHash('sha256').update(body).digest('hex'),
        uploadedById: me.userId,
      },
    });
    return attachmentOf(file);
  }

  async read(me: Me, id: string) {
    const file = await this.prisma.storedFile.findFirst({
      where: { id, purpose: 'MESSAGE' },
      include: {
        messageAttachments: {
          select: { message: { select: { conversationId: true, deletedAt: true } } },
        },
      },
    });
    if (!file) throw AppError.notFound('File');
    let ok = file.uploadedById === me.userId;
    for (const a of file.messageAttachments) {
      if (ok) break;
      if (a.message.deletedAt) continue;
      try {
        await this.access.open(me, a.message.conversationId);
        ok = true;
      } catch {
        /* not this one */
      }
    }
    if (!ok) throw AppError.notFound('File');
    return { file, body: await this.storage.get(file.storageKey) };
  }
}
