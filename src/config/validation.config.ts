import * as Joi from 'joi';

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().port().default(5000),
  API_PREFIX: Joi.string().trim().min(1).default('api/v1'),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .required(),
  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  CORS_ORIGIN: Joi.string().default('http://localhost:3000'),
  THROTTLE_TTL_MS: Joi.number().integer().positive().default(60000),
  THROTTLE_LIMIT: Joi.number().integer().positive().default(100),
  AUTH_MAX_LOGIN_ATTEMPTS: Joi.number().integer().min(1).max(20).default(5),
  AUTH_LOCKOUT_MINUTES: Joi.number().integer().min(1).max(1440).default(15),
  AUTH_EMAIL_VERIFICATION_MINUTES: Joi.number().integer().min(5).default(1440),
  AUTH_PASSWORD_RESET_MINUTES: Joi.number().integer().min(5).default(30),
  UPLOAD_DIR: Joi.string().default('./uploads'),
  MAX_FILE_SIZE_BYTES: Joi.number().integer().positive().default(5242880),
});
