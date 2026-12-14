import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react()],
    // O Vite lê apenas VITE_* no navegador. Nunca embutir segredos de servidor.
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      // iOS 12.5.8 / Safari 12 precisa de sintaxe JavaScript e CSS compatível.
      target: ["safari12", "ios12"],
      cssTarget: ["safari12", "ios12"],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
