import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/balance/**/*.ts'], testTimeout: 3600000 } });
