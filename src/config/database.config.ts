import { registerAs } from '@nestjs/config';

export interface DatabaseConfig {
  url: string;
}

export default registerAs('database', (): DatabaseConfig => {
  return {
    url: process.env.DATABASE_URL ?? '',
  };
});
