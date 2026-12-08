import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Unit tests live in tests/ (outside src/, so they never end up in the Next
// static export). See tests/README.md.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // Tests run against the real API modules with the network stubbed, never
    // the mock-auth fallbacks.
    env: { NEXT_PUBLIC_AUTH_MOCK: 'false' },
    restoreMocks: true,
  },
})
