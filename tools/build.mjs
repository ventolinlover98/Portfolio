// Dev works directly from index.html. Pages only ships bundled browser code and assets.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const outdir = '_site';
const entryPoints = ['css/main.css', 'js/main.js'];
await mkdir(outdir, { recursive: true });

const { metafile } = await build({
  entryPoints,
  outbase: '.',
  outdir,
  entryNames: '[dir]/[name]-[hash]',
  bundle: true,
  splitting: true,
  chunkNames: 'js/[name]-[hash]',
  format: 'esm',
  target: 'es2022',
  minify: true,
  // Keep the original media, relative URLs and pixel-art cursors as authored.
  external: ['../assets/*'],
  metafile: true,
});

let html = await readFile('index.html', 'utf8');
for (const [file, { entryPoint, bytes }] of Object.entries(metafile.outputs)) {
  if (!entryPoints.includes(entryPoint)) continue;
  const url = file.slice(outdir.length + 1);
  if (!html.includes('./' + entryPoint)) throw new Error('Missing HTML entry: ' + entryPoint);
  html = html.replace('./' + entryPoint, './' + url);
  console.log(url, bytes, 'bytes');
}
await cp('assets', outdir + '/assets', { recursive: true });
await writeFile(outdir + '/index.html', html);
