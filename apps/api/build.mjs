import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outFile = resolve(__dirname, 'dist/main.js');
const manifestSrc = resolve(__dirname, 'appsscript.json');
const manifestDest = resolve(__dirname, 'dist/appsscript.json');
const watch = process.argv.includes('--watch');

const REQUIRED_ENTRY_POINTS = ['doGet', 'doPost', 'setupSheets', 'checkScheduledRebuild'];

const footerBanner = `
function doGet(e) { return AppBundle.doGet(e); }
function doPost(e) { return AppBundle.doPost(e); }
function setupSheets() { return AppBundle.setupSheets(); }
function checkScheduledRebuild() { return AppBundle.checkScheduledRebuild(); }
`.trim();

mkdirSync(dirname(outFile), { recursive: true });

function copyManifestAndVerify() {
  copyFileSync(manifestSrc, manifestDest);
  const bundled = readFileSync(outFile, 'utf8');
  for (const fnName of REQUIRED_ENTRY_POINTS) {
    const pattern = new RegExp(`function\\s+${fnName}\\s*\\(`);
    if (!pattern.test(bundled)) {
      throw new Error(`Missing required top-level entry point "${fnName}" in ${outFile}`);
    }
  }
}

/** @type {import('esbuild').BuildOptions} */
const buildOptions = {
  entryPoints: [resolve(__dirname, 'src/main.ts')],
  bundle: true,
  platform: 'neutral',
  target: 'es2020',
  format: 'iife',
  globalName: 'AppBundle',
  footer: {
    js: footerBanner,
  },
  outfile: outFile,
  logLevel: 'info',
};

if (watch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  copyManifestAndVerify();
} else {
  await esbuild.build(buildOptions);
  copyManifestAndVerify();
}
