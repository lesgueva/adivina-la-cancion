import { build } from 'esbuild';
await build({
  entryPoints: ['scripts/vendor-entry.js'],
  outfile: 'public/js/vendor/firebase.js',
  bundle: true, format: 'esm', minify: true, target: 'es2020', platform: 'browser',
  legalComments: 'none', logLevel: 'info'
});
