import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { InMemoryPrismaService } from './in-memory-prisma.mock';

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface AuthTokensPayload {
  user: {
    id: string;
    email: string;
    roles: string[];
  };
  tokens: {
    accessToken: string;
    refreshToken: string;
  };
}

describe('Enterprise API (e2e)', () => {
  let app: INestApplication<App>;
  let prismaMock: InMemoryPrismaService;
  let adminCredentials: { adminId: string; adminEmail: string; adminPassword: string };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.PORT = '5001';
    process.env.API_PREFIX = 'api/v1';
    process.env.DATABASE_URL = 'postgresql://postgres:password@localhost:5432/enterprise_test';
    process.env.JWT_ACCESS_SECRET = 'e2e-test-access-secret-must-be-at-least-32-characters-long';
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_SECRET = 'e2e-test-refresh-secret-must-be-at-least-32-characters-long';
    process.env.JWT_REFRESH_EXPIRES_IN = '7d';
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    process.env.SKIP_DB_CONNECT = 'true';

    prismaMock = new InMemoryPrismaService();
    adminCredentials = await prismaMock.seedDefaults();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApplication(app, false);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns service health and correlation id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(res.headers['x-correlation-id']).toBeDefined();
    const body = res.body as ApiEnvelope<{ status: string }>;
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ok');
  });

  it('registers, enforces validation, prevents duplicate email, and rotates refresh tokens', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Bad',
        email: 'not-an-email',
        password: 'weak',
        extraField: 'should-be-rejected',
      })
      .expect(400);

    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Bob Standard',
        email: 'bob@enterprise.local',
        password: 'StrongPassword@123',
      })
      .expect(201);

    const registerBody = registerRes.body as ApiEnvelope<AuthTokensPayload>;
    expect(registerBody.success).toBe(true);
    expect(registerBody.data.user.roles).toEqual(['USER']);

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Bob Duplicate',
        email: 'bob@enterprise.local',
        password: 'StrongPassword@123',
      })
      .expect(409);

    const firstRefresh = registerBody.data.tokens.refreshToken;
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh })
      .expect(200);

    const refreshBody = refreshRes.body as ApiEnvelope<AuthTokensPayload>;
    expect(refreshBody.data.tokens.refreshToken).not.toBe(firstRefresh);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh })
      .expect(401);
  });

  it('enforces authentication, RBAC permissions, and resource ownership on users & orgs', async () => {
    await request(app.getHttpServer()).get('/api/v1/users').expect(401);

    const userLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'bob@enterprise.local',
        password: 'StrongPassword@123',
      })
      .expect(200);

    const userPayload = (userLogin.body as ApiEnvelope<AuthTokensPayload>).data;
    const userToken = userPayload.tokens.accessToken;

    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/users/${userPayload.user.id}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/users/${adminCredentials.adminId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    const orgRes = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'Bob Workspace',
        slug: 'bob-workspace',
      })
      .expect(201);

    const orgId = (orgRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .get(`/api/v1/organizations/${orgId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: adminCredentials.adminEmail,
        password: adminCredentials.adminPassword,
      })
      .expect(200);

    const adminToken = (adminLogin.body as ApiEnvelope<AuthTokensPayload>).data.tokens.accessToken;

    const usersListRes = await request(app.getHttpServer())
      .get('/api/v1/users?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const usersListBody = usersListRes.body as ApiEnvelope<unknown[]>;
    expect(usersListBody.meta?.total).toBeGreaterThanOrEqual(2);

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Charlie Manager',
        email: 'charlie@enterprise.local',
        password: 'StrongPassword@123',
      })
      .expect(201);

    const createdUserId = (createRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .delete(`/api/v1/users/${createdUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('covers permissions, notifications, files, audit-logs, and auth sessions', async () => {
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: adminCredentials.adminEmail,
        password: adminCredentials.adminPassword,
      })
      .expect(200);

    const adminPayload = (adminLogin.body as ApiEnvelope<AuthTokensPayload>).data;
    const adminToken = adminPayload.tokens.accessToken;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((meRes.body as ApiEnvelope<{ email: string }>).data.email).toBe(
      adminCredentials.adminEmail,
    );

    const sessionsRes = await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((sessionsRes.body as ApiEnvelope<unknown[]>).data.length).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .get('/api/v1/permissions?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const notifRes = await request(app.getHttpServer())
      .post('/api/v1/notifications')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        userId: adminCredentials.adminId,
        title: 'System Ready',
        message: 'All systems operational',
      })
      .expect(201);
    const notifId = (notifRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/notifications/${notifId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/files')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from('hello enterprise'), {
        filename: 'hello.txt',
        contentType: 'text/plain',
      })
      .expect(201);
    const fileId = (uploadRes.body as ApiEnvelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .get(`/api/v1/files/${fileId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/files/${fileId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((auditRes.body as ApiEnvelope<unknown[]>).data.length).toBeGreaterThanOrEqual(1);
  });
});
