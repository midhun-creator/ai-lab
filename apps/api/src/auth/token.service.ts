import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { ErrorCode } from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import { env } from '../config/env.js';

export interface AccessClaims {
  sub: string;
  sid: string;
}

const ISSUER = 'ailab';
const AUDIENCE = 'ailab-api';

@Injectable()
export class TokenService {
  private readonly key = new TextEncoder().encode(env().JWT_SECRET);

  get accessTtlSec() {
    return env().ACCESS_TOKEN_TTL_SEC;
  }

  get refreshTtlMs() {
    return env().REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  }

  signAccess(claims: AccessClaims): Promise<string> {
    return new SignJWT({ sid: claims.sid })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.accessTtlSec}s`)
      .sign(this.key);
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
        throw AppError.unauthenticated();
      }
      return { sub: payload.sub, sid: payload.sid };
    } catch (e) {
      if (e instanceof joseErrors.JWTExpired) throw new AppError(ErrorCode.TOKEN_EXPIRED);
      if (e instanceof AppError) throw e;
      throw AppError.unauthenticated();
    }
  }

  /** Opaque random refresh token; only its SHA-256 is stored. */
  newRefreshToken() {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashOpaque(token) };
  }

  hashOpaque(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}
