import { defineConfig } from 'prisma/config';

// Prisma CLI (generate, migrate) reads DATABASE_URL from the environment or from .env
try {
  process.loadEnvFile();
} catch {
  // no .env file: rely on the real environment
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env['DATABASE_URL'] ?? 'file:./data/erudit.db' },
});
