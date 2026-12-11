import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import site from './site.config.json';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // One place holds the host: site.config.json. The page head uses the token below.
    {
      name: 'site-url',
      transformIndexHtml: (html: string) => html.replaceAll('__SITE_URL__', site.url),
    },
  ],
  define: { __SITE_URL__: JSON.stringify(site.url) },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
});
