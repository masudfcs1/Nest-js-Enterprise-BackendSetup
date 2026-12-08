# Enterprise NestJS Backend API (`enterprise-api`)

A production-oriented, modular-monolith backend built with **NestJS**, **TypeScript (Strict Mode)**, **PostgreSQL**, and **Prisma ORM**. Designed around clean layered boundaries, strict DTO validation, JWT access + rotating refresh tokens, granular RBAC permissions, centralized exception mapping, structured correlation-ID logging, and automated testing.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Database Schema & Relationships](#database-schema--relationships)
- [Installation & Setup](#installation--setup)
- [Environment Configuration](#environment-configuration)
- [Database Migrations & Seeding](#database-migrations--seeding)
- [Running the Application](#running-the-application)
- [API Documentation (Swagger)](#api-documentation-swagger)
- [Authentication Flow](#authentication-flow)
- [Authorization Strategy (RBAC & Ownership)](#authorization-strategy-rbac--ownership)
- [Testing](#testing)
- [Development Conventions](#development-conventions)

---

## Architecture Overview

Every business module enforces a strict unidirectional layered architecture:

```text
Route → Middleware → Guard → Controller → DTO Validation → Service → Repository → Prisma → PostgreSQL
```

| Layer | Responsibility |
| :--- | :--- |
| **Middleware** | Assigns/propagates `x-correlation-id` across request and response headers. |
| **Guards** | Enforces global rate limiting (`ThrottlerGuard`), JWT verification (`JwtAuthGuard`), role checks (`RolesGuard`), and granular permission checks (`PermissionsGuard`). |
| **Controller** | Defines RESTful `/api/v1/*` routes, HTTP status codes, Swagger metadata, and delegates directly to services. Zero business logic or Prisma access. |
| **DTO & Pipes** | Global `ValidationPipe` strips unknown properties (`whitelist: true`), rejects unexpected fields (`forbidNonWhitelisted: true`), and transforms query primitives. |
| **Service** | Implements business rules, ownership enforcement, audit logging, and transaction boundaries via `PrismaService.runInTransaction(...)`. Never executes raw Prisma queries. |
| **Repository** | Encapsulates all Prisma queries, pagination, sorting, and `select`/`include` projections. Accepts optional `PrismaTxClient` for atomic transactions. |
| **Interceptors & Filter** | `LoggingInterceptor` logs structured request metrics without secrets. `TransformInterceptor` normalizes responses (`{ success, message, data, meta? }`). `GlobalExceptionFilter` maps `HttpException` and Prisma error codes (`P2002`, `P2025`, `P2003`, `P2014`) into safe JSON error envelopes. |

---

## Technology Stack

- **Runtime:** Node.js (v20+ / v24)
- **Framework:** NestJS 11 (`@nestjs/core`, `@nestjs/platform-express`, `@nestjs/config`, `@nestjs/terminus`)
- **Language:** TypeScript 5 (`strict: true`, `noImplicitAny: true`)
- **Database:** PostgreSQL
- **ORM:** Prisma 6 (`prisma`, `@prisma/client`)
- **Auth & Security:** `@nestjs/jwt`, `passport-jwt`, `passport-local`, `argon2`, `helmet`, `@nestjs/throttler` (multi-tier rate limiting), `compression`
- **Caching & Resilience:** `@nestjs/cache-manager`, `cache-manager`, `TimeoutInterceptor` (15s request timeout), `1mb` payload size limits
- **Validation:** `class-validator`, `class-transformer`, `joi`
- **Documentation:** `@nestjs/swagger` (OpenAPI 3)
- **Testing:** Jest, `@nestjs/testing`, Supertest
- **Code Quality:** ESLint 9 (flat config), Prettier

---

## Project Structure

```text
enterprise-api/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   │   ├── migration_lock.toml
│   │   ├── 20261208000000_init/
│   │   │   └── migration.sql
│   │   └── 20261208010000_perf_indexes/
│   │       └── migration.sql
│   └── seed.ts
├── src/
│   ├── main.ts
│   ├── app.setup.ts
│   ├── app.module.ts
│   ├── config/
│   │   ├── app.config.ts
│   │   ├── auth.config.ts
│   │   ├── database.config.ts
│   │   ├── validation.config.ts
│   │   └── index.ts
│   ├── common/
│   │   ├── constants/
│   │   ├── decorators/
│   │   ├── enums/
│   │   ├── filters/
│   │   ├── guards/
│   │   ├── interceptors/
│   │   ├── interfaces/
│   │   ├── middleware/
│   │   ├── pipes/
│   │   ├── types/
│   │   └── utils/
│   ├── database/
│   │   ├── database.module.ts
│   │   └── prisma/
│   │       ├── prisma.module.ts
│   │       └── prisma.service.ts
│   ├── shared/
│   │   ├── contracts/
│   │   ├── database/
│   │   └── pagination/
│   ├── health/
│   │   ├── health.controller.ts
│   │   └── health.module.ts
│   └── modules/
│       ├── auth/
│       ├── users/
│       ├── roles/
│       ├── permissions/
│       ├── organizations/
│       ├── notifications/
│       ├── files/
│       └── audit-logs/
├── test/
│   ├── app.e2e-spec.ts
│   ├── database.integration-spec.ts
│   ├── in-memory-prisma.mock.ts
│   └── jest-e2e.json
├── .env.example
├── eslint.config.mjs
├── nest-cli.json
├── package.json
├── tsconfig.json
└── README.md
```

---

## Database Schema & Relationships

- **Users & Profiles (`users`, `user_profiles`)**: 1-to-1 relationship (`userId @unique`, `onDelete: Cascade`) separating authentication/security fields from profile metadata, with soft deletion (`deletedAt`) and brute-force lockout fields (`failedLoginAttempts`, `lockedUntil`).
- **RBAC (`roles`, `permissions`, `user_roles`, `role_permissions`)**: Explicit many-to-many join tables with composite unique constraints (`[userId, roleId]`, `[roleId, permissionId]`), indexes, and `onDelete: Cascade`.
- **Token Management (`refresh_tokens`, `auth_tokens`)**: 1-to-many with `User`. Refresh tokens store SHA-256 hashes, `familyId` for rotation & reuse detection, `replacedByTokenId`, and session metadata (`ipAddress`, `userAgent`). `auth_tokens` handles hashed one-time email verification and password reset tokens.
- **Organizations (`organizations`, `organization_members`)**: Many-to-many membership with per-organization role (`OWNER`, `ADMIN`, `MEMBER`) plus `ownerId` FK (`onDelete: Restrict`) and soft deletion.
- **Notifications (`notifications`)**: 1-to-many per user with read tracking (`isRead`, `readAt`) and typed category (`INFO`, `WARNING`, `SECURITY`, `SYSTEM`).
- **Files (`files`)**: Stores sanitized metadata, UUID `storageKey`, SHA-256 `checksum`, uploader FK, optional organization FK (`onDelete: SetNull`), and soft deletion.
- **Audit Logs (`audit_logs`)**: Tracks actor, organization, action, resource, status (`SUCCESS`/`FAILURE`), correlation ID, and metadata.

---

## Installation & Setup

### 1. Create NestJS Application (Reference)

```bash
npm i -g @nestjs/cli
nest new enterprise-api
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure PostgreSQL

Ensure PostgreSQL is running and create the database:

```sql
CREATE DATABASE enterprise_db;
```

### 4. Configure Environment Variables

```bash
cp .env.example .env
```

Update `.env` with your PostgreSQL connection string and cryptographically strong 32+ character secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## Environment Configuration

All variables are validated at startup via Joi in `src/config/validation.config.ts`:

| Variable | Description | Default |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime mode (`development`, `production`, `test`) | `development` |
| `PORT` | HTTP server port | `5000` |
| `API_PREFIX` | Base prefix and version (`api/v1`) | `api/v1` |
| `DATABASE_URL` | PostgreSQL connection URI (required) | — |
| `JWT_ACCESS_SECRET` | Signing secret for access tokens (>=32 chars, required) | — |
| `JWT_ACCESS_EXPIRES_IN` | Access token TTL | `15m` |
| `JWT_REFRESH_SECRET` | Signing secret for refresh tokens (>=32 chars, required) | — |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token TTL | `7d` |
| `CORS_ORIGIN` | Comma-separated allowed CORS origins | `http://localhost:3000` |
| `THROTTLE_TTL_MS` | Rate limiter window in milliseconds | `60000` |
| `THROTTLE_LIMIT` | Max requests per window per IP | `100` |
| `AUTH_MAX_LOGIN_ATTEMPTS` | Failed logins before temporary lockout | `5` |
| `AUTH_LOCKOUT_MINUTES` | Lockout duration in minutes | `15` |
| `UPLOAD_DIR` | Local disk directory for uploaded files | `./uploads` |
| `MAX_FILE_SIZE_BYTES` | Maximum upload file size in bytes | `5242880` |

---

## Database Migrations & Seeding

```bash
# Generate Prisma Client from prisma/schema.prisma
npm run prisma:generate

# Create and apply a new migration during development
npm run prisma:migrate:dev -- --name init

# Apply committed migrations in staging/production
npm run prisma:migrate:deploy

# Check migration status
npm run prisma:migrate:status

# Seed default permissions, roles (SUPER_ADMIN, ADMIN, MANAGER, USER), admin user, and default org
npm run prisma:seed
```

---

## Running the Application

```bash
# Development (watch mode)
npm run start:dev

# Type-check & production build
npm run typecheck
npm run build

# Run compiled production build
npm run start:prod
```

---

## API Documentation (Swagger)

When `NODE_ENV` is not `production`, interactive OpenAPI documentation is available at:

```text
http://localhost:5000/api/docs
```

All endpoints are versioned under `/api/v1`:

- `GET /api/v1/health` — Database and memory health check (`@Public()`)
- `POST /api/v1/auth/register`, `login`, `refresh`, `logout`, `logout-all`, `forgot-password`, `reset-password`, `change-password`, `verify-email`, `resend-verification`, `GET /me`, `GET /sessions`, `DELETE /sessions/:id`
- `POST|GET|PATCH|DELETE /api/v1/users`, `PATCH /api/v1/users/:id/status`, `PUT /api/v1/users/:id/roles`
- `POST|GET|PATCH|DELETE /api/v1/roles`, `PUT /api/v1/roles/:id/permissions`
- `POST|GET|PATCH|DELETE /api/v1/permissions`
- `POST|GET|PATCH|DELETE /api/v1/organizations`, `POST /api/v1/organizations/:id/members`, `DELETE /api/v1/organizations/:id/members/:userId`
- `POST|GET|DELETE /api/v1/notifications`, `PATCH /api/v1/notifications/read-all`, `PATCH /api/v1/notifications/:id/read`
- `POST|GET|DELETE /api/v1/files`, `GET /api/v1/files/:id/download`
- `GET /api/v1/audit-logs`, `GET /api/v1/audit-logs/:id`

---

## Authentication Flow

1. **Register / Login**: Passwords are hashed using **Argon2id**. On login, `LocalAuthGuard` validates `LoginDto` first (returning `400` on invalid input) and delegates credential verification to `LocalStrategy`. Brute-force protection locks accounts after consecutive failures.
2. **Token Issuance**: Returns a short-lived JWT access token (`15m`) and a refresh token (`7d`) linked to a `familyId`. Refresh tokens are hashed with **SHA-256** before persistence.
3. **Refresh Token Rotation & Reuse Detection**: Calling `POST /api/v1/auth/refresh` atomically marks the previous refresh token as rotated and issues a replacement in the same `familyId`. If an already-rotated/revoked refresh token is presented again, the entire `familyId` is immediately revoked and a `FAILURE` audit event is logged.
4. **Revocation**: Supports single-session logout, targeted session revocation (`DELETE /auth/sessions/:id`), `logout-all`, and automatic revocation upon password reset, password change, user deactivation, or soft deletion.

---

## Authorization Strategy (RBAC & Ownership)

- **Default Roles**: `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `USER`.
- **Granular Permissions**: `users.create`, `users.read`, `users.update`, `users.delete`, `roles.manage`, `permissions.manage`, `organizations.create`, `organizations.read`, `organizations.update`, `organizations.delete`, `notifications.read`, `notifications.manage`, `files.upload`, `files.read`, `files.delete`, `audit-logs.read`.
- **Global Guards**: `JwtAuthGuard` runs on every route except those decorated with `@Public()`, followed by `RolesGuard` and `PermissionsGuard`.
- **Resource Ownership**: Services enforce ownership checks for user profiles (`/users/:id`), organizations/memberships, personal notifications, and private files. Public registration always assigns `USER` and ignores any client-supplied roles.

---

## Testing

```bash
# Run unit & controller/repository tests
npm test

# Run tests with coverage report
npm run test:cov

# Run end-to-end (Supertest) tests
npm run test:e2e

# Run live PostgreSQL integration tests (requires running PostgreSQL & migrated/seeded DB)
RUN_DB_INTEGRATION_TESTS=true npm test -- test/database.integration-spec.ts

# Lint & formatting
npm run lint
npm run format
```

---

## Development Conventions

- **Zero `any`**: Enforced by both `tsconfig.json` (`strict: true`, `noImplicitAny: true`) and ESLint (`@typescript-eslint/no-explicit-any: error`).
- **No DB queries in services**: All Prisma queries reside in `*.repository.ts` files.
- **No business logic in controllers**: Controllers only handle HTTP mapping, decorators, and DTOs.
- **Never log or return secrets**: `passwordHash`, `failedLoginAttempts`, and token hashes are excluded from all API responses and logs.
# Nest-js-Enterprise-BackendSetup
