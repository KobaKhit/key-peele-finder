// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import netlify from '@astrojs/netlify';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://keypeele.netlify.app',
  integrations: [react()],
  adapter: netlify(),
  vite: {
    plugins: [tailwindcss()],
  },
});