import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  AddMembersSchema,
  CreateGroupSchema,
  EditMessageSchema,
  MemberPrefsSchema,
  MemberRoleSchema,
  type MessageStreamEvent,
  ReactSchema,
  SendMessageSchema,
  StartDirectSchema,
  StudentDirectMessagesSchema,
  UpdateConversationSchema,
} from '@ailab/contracts';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import { CurrentUser, ReqMeta, type RequestMeta } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MessageBus } from './message-bus.js';
import { MessageFilesService } from './message-files.service.js';
import { MessagesService } from './messages.service.js';
import { meOf } from './messaging-access.js';

const uuid = new ParseUUIDPipe({ version: '7' });
type Out<T extends z.ZodType> = z.output<T>;

/** Messages for students and teachers alike: one API, permissions decided per request. */
@Controller('messages')
export class MessagesController {
  constructor(
    private readonly messages: MessagesService,
    private readonly files: MessageFilesService,
    private readonly bus: MessageBus,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  inbox(@CurrentUser() p: Principal) {
    return this.messages.inbox(meOf(p));
  }

  @Get('directory')
  directory(@CurrentUser() p: Principal) {
    return this.messages.directory(meOf(p));
  }

  @Post('direct')
  @HttpCode(200)
  direct(
    @CurrentUser() p: Principal,
    @Body(new ZodPipe(StartDirectSchema)) b: Out<typeof StartDirectSchema>,
  ) {
    return this.messages.startDirect(meOf(p), b.userId);
  }

  @Post('groups')
  @HttpCode(201)
  createGroup(
    @CurrentUser() p: Principal,
    @Body(new ZodPipe(CreateGroupSchema)) b: Out<typeof CreateGroupSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.messages.createGroup(meOf(p), b, meta);
  }

  @Put('courses/:id/student-direct-messages')
  studentDms(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(StudentDirectMessagesSchema)) b: Out<typeof StudentDirectMessagesSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.messages.setStudentDirectMessages(meOf(p), id, b.allowed, meta);
  }

  /* ───── One conversation ───── */

  @Get('conversations/:id')
  detail(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.messages.detail(meOf(p), id);
  }

  @Patch('conversations/:id')
  update(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateConversationSchema)) b: Out<typeof UpdateConversationSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.messages.update(meOf(p), id, b, meta);
  }

  @Put('conversations/:id/prefs')
  prefs(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(MemberPrefsSchema)) b: Out<typeof MemberPrefsSchema>,
  ) {
    return this.messages.prefs(meOf(p), id, b);
  }

  @Post('conversations/:id/join')
  @HttpCode(200)
  join(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.messages.join(meOf(p), id);
  }

  @Post('conversations/:id/leave')
  @HttpCode(200)
  leave(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.messages.leave(meOf(p), id);
  }

  @Post('conversations/:id/members')
  @HttpCode(200)
  addMembers(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(AddMembersSchema)) b: Out<typeof AddMembersSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.messages.addMembers(meOf(p), id, b, meta);
  }

  @Delete('conversations/:id/members/:userId')
  removeMember(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.messages.removeMember(meOf(p), id, userId, meta);
  }

  @Put('conversations/:id/members/:userId/role')
  setRole(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Param('userId', uuid) userId: string,
    @Body(new ZodPipe(MemberRoleSchema)) b: Out<typeof MemberRoleSchema>,
  ) {
    return this.messages.setRole(meOf(p), id, userId, b.role);
  }

  @Get('conversations/:id/messages')
  page(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Query('before') before?: string,
  ) {
    return this.messages.page(
      meOf(p),
      id,
      before && /^[0-9a-f-]{36}$/i.test(before) ? before : undefined,
    );
  }

  @Post('conversations/:id/messages')
  @HttpCode(201)
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  send(
    @CurrentUser() p: Principal,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SendMessageSchema)) b: Out<typeof SendMessageSchema>,
  ) {
    return this.messages.send(meOf(p), id, b);
  }

  @Post('conversations/:id/read')
  @HttpCode(200)
  read(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.messages.read(meOf(p), id);
  }

  @Post('conversations/:id/typing')
  @HttpCode(200)
  typing(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    return this.messages.typing(meOf(p), id);
  }

  /* ───── One message ───── */

  @Patch(':messageId')
  edit(
    @CurrentUser() p: Principal,
    @Param('messageId', uuid) messageId: string,
    @Body(new ZodPipe(EditMessageSchema)) b: Out<typeof EditMessageSchema>,
  ) {
    return this.messages.edit(meOf(p), messageId, b);
  }

  @Delete(':messageId')
  remove(
    @CurrentUser() p: Principal,
    @Param('messageId', uuid) messageId: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.messages.remove(meOf(p), messageId, meta);
  }

  @Post(':messageId/reactions')
  @HttpCode(200)
  react(
    @CurrentUser() p: Principal,
    @Param('messageId', uuid) messageId: string,
    @Body(new ZodPipe(ReactSchema)) b: Out<typeof ReactSchema>,
  ) {
    return this.messages.react(meOf(p), messageId, b.emoji);
  }

  /* ───── Attachments ───── */

  /** Raw file body (a PDF or a picture); the original name in `X-File-Name` (URL-encoded). */
  @Post('files')
  @HttpCode(201)
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  upload(
    @CurrentUser() p: Principal,
    @Headers('content-type') type: string | undefined,
    @Headers('x-file-name') name: string | undefined,
    @Body() body: unknown,
  ) {
    return this.files.upload(meOf(p), type, name, body);
  }

  @Get('files/:id')
  async download(@CurrentUser() p: Principal, @Param('id', uuid) id: string) {
    const { file, body } = await this.files.read(meOf(p), id);
    const ascii = file.filename.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    return new StreamableFile(body, {
      type: file.contentType,
      length: body.length,
      disposition: `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }

  /* ───── Live updates ───── */

  /**
   * Server-sent events for the signed-in person. Read with fetch (the token goes in the
   * Authorization header, never the URL). The stream ends when the session does.
   */
  @Get('stream')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  stream(@CurrentUser() p: Principal, @Res() reply: FastifyReply) {
    meOf(p);
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    const send = (e: MessageStreamEvent) => raw.write(`data: ${JSON.stringify(e)}\n\n`);
    send({ type: 'ready' });
    const off = this.bus.subscribe(p.userId, send);
    const beat = setInterval(async () => {
      raw.write(': keep-alive\n\n');
      const s = await this.prisma.userSession
        .findUnique({ where: { id: p.sessionId }, select: { revokedAt: true, expiresAt: true } })
        .catch(() => null);
      if (!s || s.revokedAt || s.expiresAt < new Date()) close();
    }, 25_000);
    beat.unref();
    const close = () => {
      clearInterval(beat);
      off();
      untrack();
      if (!raw.writableEnded) raw.end();
    };
    const untrack = this.bus.track(close);
    raw.on('close', close);
  }
}
