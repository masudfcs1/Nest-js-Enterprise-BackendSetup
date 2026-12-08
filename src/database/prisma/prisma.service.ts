import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export type PrismaTxClient = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
      ],
    });
  }

  async onModuleInit(): Promise<void> {
    (this as unknown as { $on: (event: string, cb: (e: { message: string }) => void) => void }).$on(
      'error',
      (event) => {
        this.logger.error(`Prisma error: ${event.message}`);
      },
    );

    if (process.env.SKIP_DB_CONNECT === 'true') {
      return;
    }

    await this.$connect();
    this.logger.log('Database connection established');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  async runInTransaction<T>(fn: (tx: PrismaTxClient) => Promise<T>): Promise<T> {
    return this.$transaction((tx) => fn(tx));
  }

  async ping(): Promise<boolean> {
    await this.$queryRaw`SELECT 1`;
    return true;
  }
}
