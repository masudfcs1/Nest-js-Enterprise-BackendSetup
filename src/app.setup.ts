import { INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { createGlobalValidationPipe } from './common/pipes/validation-pipe.factory';
import { AppConfig } from './config/app.config';

export function resolvePrefixAndVersion(rawPrefix: string): {
  globalPrefix: string;
  defaultVersion: string;
} {
  const cleaned = rawPrefix.replace(/^\/+|\/+$/g, '');
  const match = /^(.*)\/v(\d+)$/.exec(cleaned);
  if (match) {
    return {
      globalPrefix: match[1] || 'api',
      defaultVersion: match[2],
    };
  }

  return {
    globalPrefix: cleaned || 'api',
    defaultVersion: '1',
  };
}

export function configureApplication(app: INestApplication, enableSwagger = true): void {
  const configService = app.get(ConfigService);
  const appCfg = configService.get<AppConfig>('app');

  const { globalPrefix, defaultVersion } = resolvePrefixAndVersion(appCfg?.apiPrefix ?? 'api/v1');

  app.enableShutdownHooks();
  app.use(helmet());
  app.use(compression());
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  app.enableCors({
    origin: appCfg?.corsOrigins ?? ['http://localhost:3000'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-correlation-id'],
  });

  app.setGlobalPrefix(globalPrefix);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion,
  });

  app.useGlobalPipes(createGlobalValidationPipe());

  if (enableSwagger && appCfg?.nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Enterprise NestJS API')
      .setDescription(
        'Enterprise modular monolith backend built with NestJS, PostgreSQL, Prisma ORM, JWT Rotation, and RBAC.',
      )
      .setVersion('1.0.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter JWT access token',
        },
        'JWT-auth',
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${globalPrefix}/docs`, app, document, {
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }
}
