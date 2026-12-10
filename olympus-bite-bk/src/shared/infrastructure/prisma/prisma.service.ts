import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Ajusta los parámetros del pool de conexiones PostgreSQL/PgBouncer para que
 * picos concurrentes de atletas + entrenadores + Agente IA no agoten el límite
 * por defecto de Prisma (connection_limit=5 en máquinas de 1-2 vCPU).
 */
export function buildPooledDatabaseUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '25');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '30');
    }
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', '15');
    }
    if (
      parsed.port === '6543' &&
      !parsed.searchParams.has('pgbouncer')
    ) {
      parsed.searchParams.set('pgbouncer', 'true');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const pooledUrl = buildPooledDatabaseUrl(process.env.DATABASE_URL);
    super(
      pooledUrl
        ? { datasources: { db: { url: pooledUrl } } }
        : undefined,
    );
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log(
      'Pool PostgreSQL inicializado (connection_limit>=25, pool_timeout>=30s).',
    );
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
