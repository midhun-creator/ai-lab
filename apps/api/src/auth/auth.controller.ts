import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import {
  type ChangePasswordRequest,
  ChangePasswordRequestSchema,
  type ForgotPasswordRequest,
  ForgotPasswordRequestSchema,
  type ForgotPasswordResponse,
  type LoginRequest,
  LoginRequestSchema,
  type LoginResponse,
  type MeResponse,
  type RefreshRequest,
  RefreshRequestSchema,
  type ResetPasswordRequest,
  ResetPasswordRequestSchema,
  type Session,
  type VerifyResetCodeRequest,
  VerifyResetCodeRequestSchema,
  type VerifyResetCodeResponse,
} from '@ailab/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  AllowInMaintenance,
  CurrentUser,
  Public,
  ReqMeta,
  type RequestMeta,
} from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { env } from '../config/env.js';
import type { Principal } from '../iam/principal.js';
import { AuthService, type IssuedTokens } from './auth.service.js';
import { PasswordResetService } from './password-reset.service.js';

export const REFRESH_COOKIE = 'ailab_rt';
const COOKIE_PATH = '/v1/auth';

function isMobile(req: FastifyRequest) {
  return req.headers['x-client'] === 'mobile';
}

@AllowInMaintenance()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly reset: PasswordResetService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: env().LOGIN_RATE_LIMIT_PER_MIN, timeWindow: '1 minute' } })
  async login(
    @Body(new ZodPipe(LoginRequestSchema)) body: LoginRequest,
    @ReqMeta() meta: RequestMeta,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponse> {
    const { response, tokens } = await this.auth.login(body.identifier, body.password, meta);
    return { ...response, ...this.deliverRefresh(req, reply, tokens) };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  async refresh(
    @Body(new ZodPipe(RefreshRequestSchema)) body: RefreshRequest,
    @ReqMeta() meta: RequestMeta,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ accessToken: string; expiresIn: number; refreshToken?: string }> {
    const presented = isMobile(req) ? body.refreshToken : req.cookies[REFRESH_COOKIE];
    const tokens = await this.auth.refresh(presented, meta);
    return {
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
      ...this.deliverRefresh(req, reply, tokens),
    };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentUser() principal: Principal,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.logout(principal, meta);
    reply.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
  }

  @Get('sessions')
  sessions(@CurrentUser() principal: Principal): Promise<Session[]> {
    return this.auth.listSessions(principal);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  async revokeSession(
    @CurrentUser() principal: Principal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.auth.revokeSession(principal, id, meta);
  }

  @Post('password/change')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async changePassword(
    @CurrentUser() principal: Principal,
    @Body(new ZodPipe(ChangePasswordRequestSchema)) body: ChangePasswordRequest,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.auth.changePassword(principal, body.currentPassword, body.newPassword, meta);
  }

  /** Step 1 of "Forgot password": e-mails a one-time code. Same answer whether or not the address has an account. */
  @Public()
  @Post('password/forgot')
  @HttpCode(202)
  @RouteConfig({ rateLimit: { max: env().RESET_RATE_LIMIT_PER_MIN, timeWindow: '1 minute' } })
  forgotPassword(
    @Body(new ZodPipe(ForgotPasswordRequestSchema)) body: ForgotPasswordRequest,
    @ReqMeta() meta: RequestMeta,
  ): Promise<ForgotPasswordResponse> {
    return this.reset.requestCode(body.email, meta);
  }

  /** Step 2: exchanges a correct code for a short-lived, single-use reset ticket. */
  @Public()
  @Post('password/verify')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: env().RESET_RATE_LIMIT_PER_MIN, timeWindow: '1 minute' } })
  verifyResetCode(
    @Body(new ZodPipe(VerifyResetCodeRequestSchema)) body: VerifyResetCodeRequest,
    @ReqMeta() meta: RequestMeta,
  ): Promise<VerifyResetCodeResponse> {
    return this.reset.verifyCode(body.email, body.code, meta);
  }

  /** Step 3: sets the new password with the ticket and signs the account out everywhere. */
  @Public()
  @Post('password/reset')
  @HttpCode(204)
  @RouteConfig({ rateLimit: { max: env().RESET_RATE_LIMIT_PER_MIN, timeWindow: '1 minute' } })
  async resetPassword(
    @Body(new ZodPipe(ResetPasswordRequestSchema)) body: ResetPasswordRequest,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.reset.resetPassword(body.resetToken, body.newPassword, meta);
  }

  /** Web: httpOnly cookie. Mobile: token in body (stored in secure storage by the app). */
  private deliverRefresh(req: FastifyRequest, reply: FastifyReply, tokens: IssuedTokens) {
    if (isMobile(req)) return { refreshToken: tokens.refreshToken };
    reply.setCookie(REFRESH_COOKIE, tokens.refreshToken, {
      httpOnly: true,
      secure: env().NODE_ENV === 'production',
      sameSite: 'strict',
      path: COOKIE_PATH,
      expires: tokens.refreshExpiresAt,
    });
    return {};
  }
}

@AllowInMaintenance()
@Controller('me')
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  me(@CurrentUser() principal: Principal): Promise<MeResponse> {
    return this.auth.me(principal.userId);
  }
}
