/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The studio imports the site's own markdown renderer (../src/content/renderMarkdown.ts)
// so the preview always matches what the live site shows. In the browser-only
// dev mode it also seeds its in-memory files from ../public/content.
export default defineConfig({
  plugins: [react()],
  // The 3D preview reuses the site's viewer (../src/hud/ModelViewer.tsx), whose
  // three.js packages live in the site's node_modules. One copy of React for both.
  resolve: { dedupe: ['react', 'react-dom'] },
  clearScreen: false,
  base: '/',
  server: {
    port: 1430,
    strictPort: true,
    fs: { allow: ['..'] },
    watch: { ignored: ['**/src-tauri/**'] },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
