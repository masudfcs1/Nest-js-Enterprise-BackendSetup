import { Injectable, Logger } from '@nestjs/common';
import { AuthTokenDispatchPayload } from './interfaces/auth-context.interface';

@Injectable()
export class AuthDispatcherService {
  private readonly logger = new Logger(AuthDispatcherService.name);

  sendEmailVerification(payload: AuthTokenDispatchPayload): Promise<void> {
    this.logger.log(
      `Queued email verification notification for userId=${payload.userId} expiresAt=${payload.expiresAt.toISOString()}`,
    );
    return Promise.resolve();
  }

  sendPasswordReset(payload: AuthTokenDispatchPayload): Promise<void> {
    this.logger.log(
      `Queued password reset notification for userId=${payload.userId} expiresAt=${payload.expiresAt.toISOString()}`,
    );
    return Promise.resolve();
  }
}
