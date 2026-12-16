import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'PULSEOPS_');
  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      proxy: {
        '/api': { target: env.PULSEOPS_API_PROXY_TARGET || 'http://127.0.0.1:3000' },
        ...(mode === 'development' && {
          '^/demo-control/mode(?:\\?|$)': {
            target: 'http://127.0.0.1:4000',
            rewrite: (path) => path.replace(/^\/demo-control/, ''),
          },
        }),
      },
    },
  };
});
