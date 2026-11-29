import { defineConfig } from 'vite';
// base './' -> funktioniert unter https://<user>.github.io/<repo>/ ohne festen Pfad
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Three.js (~600 kB) vom Spielkern trennen — sicheres manuelles Splitting
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
        },
      },
    },
  },
});
