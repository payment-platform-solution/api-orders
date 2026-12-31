import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // O SWC emite os metadados de decorator que o NestJS, o TypeORM e o AutoMapper usam.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    hookTimeout: 120_000,
    // Os testes e2e usam o mesmo banco.
    fileParallelism: false,
  },
});
