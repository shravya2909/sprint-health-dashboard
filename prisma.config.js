import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // For Supabase, migrations should use the direct (non-pooled) connection.
    // Falls back to '' so `prisma generate` (run on npm install) works before .env exists.
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || '',
  },
});
