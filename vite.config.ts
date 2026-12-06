import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  build: {
    // @actual-app/api is one large chunk (Actual's budget engine with its worker and
    // WebAssembly inlined). It is only fetched when a budget file is opened.
    chunkSizeWarningLimit: 5000,
  },
});
