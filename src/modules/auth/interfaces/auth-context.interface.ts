export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
}

export interface AuthTokenDispatchPayload {
  userId: string;
  email: string;
  name: string;
  token: string;
  expiresAt: Date;
}
