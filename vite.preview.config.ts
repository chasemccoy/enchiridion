/**
 * Runs this branch as a preview beside the live app, on its own copy of the data.
 *
 * The page and its API share one address (the API under /api), so the preview needs no Caddy host.
 * The API itself still checks devices (backend/api/auth.ts): this proxy stands in for Caddy, passing
 * the API's name as `Host` and the visitor's address as `X-Forwarded-For`. Needs
 * ENCHIRIDION_API_HOST set to a name that isn't production's, as `pnpm preview:branch` does.
 */
import base from './vite.config';
import { defineConfig, mergeConfig } from 'vite';
import { z } from 'zod/v4';

const API_PREFIX = '/api';
const apiHost = z.string().min(1).parse(process.env.ENCHIRIDION_API_HOST);
const backendPort = z.coerce.number().parse(process.env.BACKEND_PORT);

export default mergeConfig(
  base,
  defineConfig({
    define: { 'import.meta.env.API_PREFIX': JSON.stringify(API_PREFIX) },
    server: {
      strictPort: true,
      proxy: {
        [API_PREFIX]: {
          target: `http://127.0.0.1:${backendPort}`,
          rewrite: (path) => path.slice(API_PREFIX.length),
          configure(proxy) {
            proxy.on('proxyReq', (proxyReq, req) => {
              proxyReq.setHeader('Host', apiHost);
              // Overwritten, never appended to: a visitor can't claim another address.
              proxyReq.setHeader(
                'X-Forwarded-For',
                (req.socket.remoteAddress ?? '').replace(/^::ffff:/, ''),
              );
              // The preview's own pages are same-origin. Any other site's keep their Origin, and the
              // API refuses them.
              if (req.headers.origin === `http://${req.headers.host}`) {
                proxyReq.removeHeader('Origin');
              }
            });
          },
        },
      },
    },
  }),
);
