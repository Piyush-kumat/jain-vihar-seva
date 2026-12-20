import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const DEFAULT_API = 'https://vihar-hub-api.vihar-hub.workers.dev';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VRHUB_API || DEFAULT_API;

  return {
    plugins: [react(), tailwindcss()],
    build: {
      target: 'es2022',
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'data-vendor',
                test: /node_modules[\\/](@tanstack[\\/]react-query|zod)[\\/]/,
                priority: 20,
              },
              {
                name: 'ui-vendor',
                test: /node_modules[\\/](@base-ui|sonner)[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    server: {
      port: 5174,
      proxy: {
        // The browser app only knows /api. In development Vite forwards it to
        // the same API the mobile app uses; the Worker does the same in production.
        '/api': {
          target,
          changeOrigin: true,
          rewrite: path => path.replace(/^\/api/, ''),
        },
      },
    },
  };
});
