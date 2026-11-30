/**
 * Bundles client/main.ts into public/app.js.
 *   node scripts/build-client.ts          one-off (minified unless NODE_ENV=local)
 *   node scripts/build-client.ts --watch  rebuild on change (dev)
 */
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');

const options: esbuild.BuildOptions = {
  bundle: true,
  entryPoints: ['client/main.ts'],
  format: 'esm',
  logLevel: 'info',
  minify: !watch,
  outfile: 'public/app.js',
  sourcemap: true,
  // iOS 15+ Safari, current Chrome/Brave/Firefox
  target: ['es2022', 'safari15', 'chrome100', 'firefox100'],
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
