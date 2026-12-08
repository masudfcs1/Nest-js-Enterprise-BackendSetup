export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  roles: string[];
  permissions: string[];
}

export interface JwtPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
  familyId?: string;
  jti?: string;
}
