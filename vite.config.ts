import { fileURLToPath } from 'node:url';
import { defineConfig, type Connect } from 'vite';
import react from '@vitejs/plugin-react';
import { interviewData, interviewDataPath } from './src/data/interviewData.ts';
import { scoresData, scoresDataPath } from './src/data/scoresData.ts';
import { venuesData, venuesDataPath } from './src/data/venuesData.ts';
import { isPublicPathEnabled } from './src/data/publicFeatures.ts';

const staticDataFeeds = new Map<string, string>([
  [interviewDataPath, JSON.stringify(interviewData, null, 2)],
  [scoresDataPath, JSON.stringify(scoresData)],
  [venuesDataPath, JSON.stringify(venuesData, null, 2)],
]);

const checkPublicPath: Connect.NextHandleFunction = (req, res, next) => {
  if (isPublicPathEnabled(req.url?.split('?')[0] ?? '/')) return next();
  res.writeHead(404, { 'Cache-Control': 'no-store' });
  res.end();
};

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'public-routes',
      configureServer(server) {
        server.middlewares.use(checkPublicPath);
      },
      configurePreviewServer(server) {
        server.middlewares.use(checkPublicPath);
      },
    },
    {
      name: 'public-data-feeds',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const payload = staticDataFeeds.get(req.url?.split('?')[0] ?? '');
          if (!payload) return next();
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.end(payload);
        });
      },
      generateBundle() {
        for (const [path, source] of staticDataFeeds) {
          this.emitFile({ type: 'asset', fileName: path.slice(1), source });
        }
      },
    },
    {
      name: 'local-admin',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url && /^\/admin\/?(?=\?|$)/.test(req.url)) {
            req.url = req.url.replace(/^\/admin\/?/, '/admin.html');
          }
          next();
        });
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        public: fileURLToPath(new URL('./index.html', import.meta.url)),
        admin: fileURLToPath(new URL('./admin.html', import.meta.url)),
      },
    },
  },
  // Build timestamp, baked into the bundle so the About page can show "最後更新".
  // Evaluated when the build runs (i.e. at deploy time in CI).
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3000',
    },
  },
});
