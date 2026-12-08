import { Request } from 'express';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export interface RequestWithContext extends Request {
  correlationId?: string;
  user?: AuthenticatedUser;
}
