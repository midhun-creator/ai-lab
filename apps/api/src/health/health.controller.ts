import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/decorators.js';
import { AppError } from '../common/app-error.js';
import { ErrorCode } from '@ailab/contracts';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Process is up. */
  @Public()
  @Get('health/live')
  live() {
    return { status: 'ok' };
  }

  /** Dependencies needed to serve traffic are reachable. */
  @Public()
  @Get('health/ready')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new AppError(ErrorCode.SERVICE_UNAVAILABLE, 'Database is unreachable.');
    }
    return { status: 'ok', checks: { database: 'up' } };
  }

  /** Authoritative server time; clients use it to offset countdown displays. */
  @Public()
  @Get('time')
  time() {
    return { now: new Date().toISOString() };
  }
}
