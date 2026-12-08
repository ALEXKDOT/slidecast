// Keep the document renderers on the same origin as the app, including the PDF worker.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = await mkdtemp(join(tmpdir(),'slidecast-'));
try {
  for (const [name, url] of [
    ['pdf','https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-5.4.149.tgz'],
    ['pptx','https://codeload.github.com/bowespublishing/pptx-browser/tar.gz/de10579c8e0e8a4a374eeba46019e561d4fb1d49']
  ]) {
    const dir = join(temp,name), archive = join(temp,name+'.tgz');
    await mkdir(dir);
    execFileSync('curl',['--fail','--silent','--show-error','--location','--retry','3','--output',archive,url]);
    execFileSync('tar',['-xzf',archive,'--strip-components=1','-C',dir]);
    const target = '.vendor/'+name;
    await mkdir(target+'/build',{recursive:true});
    const paths = name === 'pdf' ? ['build/pdf.min.mjs','build/pdf.worker.min.mjs','cmaps','standard_fonts','wasm','iccs','LICENSE'] : ['src','LICENSE'];
    for (const path of paths) await cp(join(dir,path),join(target,path),{recursive:true});
  }
} finally { await rm(temp,{recursive:true,force:true}); }
