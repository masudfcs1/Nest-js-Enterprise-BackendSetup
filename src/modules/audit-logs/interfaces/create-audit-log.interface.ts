import { AuditStatus, Prisma } from '@prisma/client';
import { PrismaTxClient } from '../../../database/prisma/prisma.service';

export interface CreateAuditLogInput {
  actorId?: string | null;
  organizationId?: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  status?: AuditStatus;
  ipAddress?: string | null;
  userAgent?: string | null;
  correlationId?: string | null;
  metadata?: Prisma.InputJsonValue;
  tx?: PrismaTxClient;
}
