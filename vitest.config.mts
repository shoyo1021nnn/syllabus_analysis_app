import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // .env.local などを読み込まない（テストは Supabase / OpenAI に接続しない）
  envDir: false,
  resolve: {
    // tsconfig.json の paths と同じ別名
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
