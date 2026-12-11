import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Content Security Policy for the published site. GitHub Pages cannot send
 * headers, so it goes in a <meta> tag, and only in the build: the dev server
 * needs inline scripts for hot reload.
 *
 * Scripts only from the site itself (plus WebAssembly for the Draco 3D
 * decoder), media only from the site and Google Drive, no plugins, no forms,
 * no <base> tricks. If someone ever got HTML into an article, the browser
 * would still refuse to run their script or send data anywhere else.
 */
const DRIVE = 'https://www.googleapis.com https://drive.usercontent.google.com https://*.googleusercontent.com';
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${DRIVE}`,
  `media-src 'self' blob: ${DRIVE}`,
  `connect-src 'self' data: blob: ${DRIVE}`,
  "font-src 'self'",
  // Inline YouTube players only; nothing else may be framed.
  'frame-src https://www.youtube-nocookie.com https://www.youtube.com',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: html => html.replace(
      '<meta charset="UTF-8"/>',
      `<meta charset="UTF-8"/><meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}"/><meta name="referrer" content="strict-origin-when-cross-origin"/>`,
    ),
  };
}

export default defineConfig({
  plugins: [react(), contentSecurityPolicy()],
  base: './',
  server: { watch: { ignored: ['**/cms/**', '**/studio/**', '**/_backup*/**'] } },
  test: { exclude: ['**/node_modules/**', '**/dist/**', 'cms/**', 'studio/**', '_backup*/**'] },
});
