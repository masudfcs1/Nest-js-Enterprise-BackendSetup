import { PrismaTxClient } from '../../database/prisma/prisma.service';

export interface TransactionalContext {
  tx?: PrismaTxClient;
}
