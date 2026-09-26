import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

if (!process.env.DATABASE_URL) {
  console.warn('DATABASE_URL is not set — every data endpoint will fail until it is. See README.');
}

// Prisma 7 talks to Postgres through a driver adapter (node-postgres here).
// DATABASE_URL may be a local Postgres or a Supabase pooled connection string.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
