import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ base: './', plugins: [react()], build: { target: 'chrome140', chunkSizeWarningLimit: 3000, assetsInlineLimit: 0 }, publicDir: 'public' });
