import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE || '/RoadVision-AI/',
  build: { chunkSizeWarningLimit: 900 },
  optimizeDeps: { exclude: ['onnxruntime-web'] }, // keeps ORT's wasm URL resolvable in dev
  test: { include: ['src/**/*.test.js'] },
});
