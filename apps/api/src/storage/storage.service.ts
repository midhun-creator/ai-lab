import { Injectable } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';
import { AppError } from '../common/app-error.js';
import { ErrorCode } from '@ailab/contracts';
import { env } from '../config/env.js';

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) =>
  createHmac('sha256', key).update(data).digest();

/** RFC 3986 encoding of one path segment, as Signature V4 expects. */
const encodeSegment = (s: string) =>
  encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/**
 * Object storage (S3-compatible: RustFS in development) for uploaded files. A deliberately
 * small client: put, get and delete one object, each signed with AWS Signature V4 using
 * Node's own crypto, so no SDK is needed. The bucket is private; the API is the only way in.
 */
@Injectable()
export class StorageService {
  private readonly endpoint = new URL(env().S3_ENDPOINT);
  private readonly bucket = env().S3_BUCKET;
  private readonly region = env().S3_REGION;
  private readonly pathStyle = env().S3_FORCE_PATH_STYLE;

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const res = await this.send('PUT', key, body, { 'content-type': contentType });
    if (!res.ok) throw this.failure('store', res);
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.send('GET', key);
    if (res.status === 404) throw AppError.notFound('File');
    if (!res.ok) throw this.failure('read', res);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    const res = await this.send('DELETE', key);
    if (!res.ok && res.status !== 404) throw this.failure('delete', res);
  }

  /** Admin health check: true when the bucket answers with these credentials. */
  async ping(): Promise<{ ok: boolean; status: number }> {
    const res = await this.send('GET', '.ailab-health-check');
    return { ok: res.ok || res.status === 404, status: res.status };
  }

  /** Public facts about the configuration (never the keys). */
  describe() {
    return {
      bucket: this.bucket,
      endpoint: `${this.endpoint.protocol}//${this.endpoint.host}`,
      forcePathStyle: this.pathStyle,
    };
  }

  private failure(action: string, res: Response) {
    return new AppError(
      ErrorCode.SERVICE_UNAVAILABLE,
      `File storage could not ${action} the file (status ${res.status}). Try again shortly.`,
    );
  }

  private async send(
    method: 'GET' | 'PUT' | 'DELETE',
    key: string,
    body?: Buffer,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const { S3_ACCESS_KEY: accessKey, S3_SECRET_KEY: secretKey } = env();
    const host = this.pathStyle ? this.endpoint.host : `${this.bucket}.${this.endpoint.host}`;
    const path =
      (this.pathStyle ? `/${encodeSegment(this.bucket)}/` : '/') +
      key.split('/').map(encodeSegment).join('/');

    const now = new Date();
    const amzDate = now
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
    const day = amzDate.slice(0, 8);
    const payloadHash = sha256(body ?? '');
    const scope = `${day}/${this.region}/s3/aws4_request`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonical = [
      method,
      path,
      '',
      `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`,
      signedHeaders,
      payloadHash,
    ].join('\n');
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
    const signingKey = hmac(
      hmac(hmac(hmac(`AWS4${secretKey}`, day), this.region), 's3'),
      'aws4_request',
    );
    const signature = createHmac('sha256', signingKey).update(toSign).digest('hex');

    try {
      return await fetch(`${this.endpoint.protocol}//${host}${path}`, {
        method,
        headers: {
          ...headers,
          'x-amz-content-sha256': payloadHash,
          'x-amz-date': amzDate,
          authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
        },
        body: body ? new Uint8Array(body) : undefined,
      });
    } catch {
      throw new AppError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'File storage is not reachable. Try again shortly.',
      );
    }
  }
}
