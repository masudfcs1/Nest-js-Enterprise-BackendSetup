import { registerAs } from '@nestjs/config';

export interface AuthConfig {
  jwtAccessSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshSecret: string;
  jwtRefreshExpiresIn: string;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  emailVerificationMinutes: number;
  passwordResetMinutes: number;
}

export default registerAs('auth', (): AuthConfig => {
  return {
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
    maxLoginAttempts: parseInt(process.env.AUTH_MAX_LOGIN_ATTEMPTS ?? '5', 10),
    lockoutMinutes: parseInt(process.env.AUTH_LOCKOUT_MINUTES ?? '15', 10),
    emailVerificationMinutes: parseInt(process.env.AUTH_EMAIL_VERIFICATION_MINUTES ?? '1440', 10),
    passwordResetMinutes: parseInt(process.env.AUTH_PASSWORD_RESET_MINUTES ?? '30', 10),
  };
});
