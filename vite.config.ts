import { defineConfig } from 'vite';

// Set by `tauri dev` for a device on the network (mobile); unused on desktop.
const host = process.env.TAURI_DEV_HOST;
// Set by the Tauri CLI during `tauri dev` / `tauri build`.
const platform = process.env.TAURI_ENV_PLATFORM;
const debug = !!process.env.TAURI_ENV_DEBUG;

export default defineConfig({
  // Relative asset URLs: the page is served by the Tauri protocol (tauri://localhost, http://tauri.localhost).
  base: './',
  // Keep the Rust compiler output visible in `tauri dev`.
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  server: {
    // Must match `build.devUrl` of src-tauri/tauri.conf.json.
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 5174 } : undefined,
    watch: {
      // The Rust side is rebuilt by the Tauri CLI.
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // WebView2 (Chromium) on Windows, WebKit on macOS and Linux: module workers need Safari 15.
    target: platform === 'windows' ? 'chrome105' : 'safari15',
    minify: debug ? false : 'esbuild',
    sourcemap: debug,
  },
});
