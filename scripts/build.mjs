import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
await rm('dist', {recursive: true, force: true});
await mkdir('dist/assets', {recursive: true});
await cp('public', 'dist', {recursive: true});
if (process.env.FIREBASE_WEB_CONFIG) {
  const source = JSON.parse(process.env.FIREBASE_WEB_CONFIG);
  const config = {};
  for (const k of ['apiKey','projectId','appId','authDomain','databaseURL']) {
    if (typeof source[k] !== 'string' || !source[k]) throw Error('Missing Firebase web config field: '+k);
    config[k] = source[k];
  }
  await writeFile('dist/firebase-config.json', JSON.stringify(config));
}
const options = {entryPoints: ['src/main.jsx'], bundle: true, format: 'esm', target: 'es2022', minify: true, outfile: 'dist/assets/app.js', jsx: 'automatic', legalComments: 'eof'};
if (!existsSync('.vendor/pptx/src/index.js') || !existsSync('.vendor/pdf/build/pdf.min.mjs') || !existsSync('.vendor/pdf/build/pdf.worker.min.mjs')) throw Error('Run npm run vendor first.');
await build({entryPoints:['.vendor/pptx/src/index.js'],bundle:true,minify:true,format:'esm',outfile:'dist/assets/pptx.mjs',legalComments:'eof'});
await cp('.vendor/pdf', 'dist/assets/pdf', {recursive:true});
await cp('.vendor/pptx/LICENSE', 'dist/assets/PPTX-LICENSE.txt');
if (process.argv.includes('--serve')) {
  const dev = await context(options);
  await dev.watch();
  const {port} = await dev.serve({host:'127.0.0.1',port:Number(process.env.PORT||4173),servedir:'dist'});
  console.log('Slidecast at http://127.0.0.1:'+port);
} else {
  await build(options);
  console.log('Built GitHub Pages site in dist/');
}
