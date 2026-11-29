// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';

const proxy = { '/api': { target: process.env.HOGARPRO_API_ORIGIN || 'http://127.0.0.1:3001', changeOrigin: true } };
export default defineConfig({
 devToolbar: { enabled: false },
 integrations: [react()],
 adapter: node({ mode: 'standalone' }),
 server: { port: 4321, host: '127.0.0.1' },
 vite: { plugins: [tailwindcss()], server: { strictPort: true, proxy }, preview: { proxy } }
});
