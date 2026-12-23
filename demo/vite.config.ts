import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react()],
  define: { __DEV__: 'false', 'process.env.EXPO_OS': '"web"' },
  resolve: {
    alias: [{ find: '@react-native/assets-registry/registry', replacement: 'react-native-web/dist/modules/AssetRegistry' }, { find: /^react-native$/, replacement: `${import.meta.dirname}/react-native.ts` }, { find: /^react-native-svg$/, replacement: 'react-native-svg/lib/module/ReactNativeSVG.web.js' }],
    extensions: ['.web.js', '.web.tsx', '.tsx', '.ts', '.js', '.json'],
  },
  build: { outDir: '../dist', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { fs: { allow: ['..'] } },
});
