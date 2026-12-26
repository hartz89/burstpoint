import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import burstpoint from '../dist/vite.js';
export default defineConfig({ root: import.meta.dirname, plugins: [react(), burstpoint({ open: true })] });
