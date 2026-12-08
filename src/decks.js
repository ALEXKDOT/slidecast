import { LIMITS, validManifest } from './live/protocol.js';

// Canvas may silently export PNG when the requested encoder is unavailable.
function encodeSlide(canvas, quality) {
  const first = canvas.toDataURL('image/webp', quality);
  if (first.startsWith('data:image/webp;base64,')) return first;
  const fallback = canvas.toDataURL('image/jpeg', quality);
  if (fallback.startsWith('data:image/jpeg;base64,')) return fallback;
  if (first.startsWith('data:image/png;base64,')) return first;
  if (fallback.startsWith('data:image/png;base64,')) return fallback;
  throw Error('This browser could not render a slide image.');
}

export async function importDeck(file, progress) {
  const format = file.name.split('.').pop().toUpperCase();
  if (!['PDF','PPTX'].includes(format)) throw Error('Choose a PDF or a PowerPoint .pptx file.');
  if (file.size > LIMITS.source) throw Error('This file exceeds the 40 MiB limit.');
  let renderer, pdf, count;
  try {
    if (format === 'PDF') {
      const base = new URL('./assets/pdf/', document.baseURI).href;
      const lib = await import(base+'build/pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = base+'build/pdf.worker.min.mjs';
      pdf = await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,enableXfa:false,cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',wasmUrl:base+'wasm/',iccUrl:base+'iccs/'}).promise;
      count = pdf.numPages;
    } else {
      const { default: PptxRenderer } = await import(new URL('./assets/pptx.mjs', document.baseURI).href);
      renderer = new PptxRenderer(); await renderer.load(file); count = renderer.slideCount;
    }
    if (!count || count > LIMITS.pages) throw Error('Choose a file with 1–120 slides or pages.');
    const slides = {}; let size=0;
    for (let n=1;n<=count;n++) {
      progress('Preparing slide '+n+' of '+count+'…');
      const canvas = document.createElement('canvas');
      if (pdf) {
        const page = await pdf.getPage(n), unit = page.getViewport({scale:1});
        const viewport = page.getViewport({scale:1600/Math.max(unit.width,unit.height)});
        canvas.width=Math.ceil(viewport.width); canvas.height=Math.ceil(viewport.height);
        await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport,background:'#fff'}).promise;
        page.cleanup();
      } else {
        const aspect = renderer.slideSize.cx/renderer.slideSize.cy;
        if (!Number.isFinite(aspect) || aspect<0.1 || aspect>10) throw Error('Unsupported slide dimensions.');
        await renderer.renderSlide(n-1,canvas,Math.round(1600*Math.min(aspect,1)));
      }
      const image = encodeSlide(canvas,0.87);
      slides['p'+n]=image; size+=image.length; canvas.width=canvas.height=1;
      if (size>LIMITS.encoded) throw Error('The rendered deck exceeds 12 MiB. Compress the images or split the deck.');
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    return {manifest:{id:crypto.randomUUID(),title:file.name.slice(0,160),format,count},slides};
  } catch (e) {
    if (e.name==='PasswordException') throw Error('Open an unlocked copy of this PDF.');
    throw e;
  } finally { if (pdf) await pdf.destroy(); renderer?.destroy(); }
}

export function sampleDeck() {
  const pages = [
    ['Welcome to Slidecast','A shared screen, on every screen.'],
    ['Explore the deck','Use the arrows to move between slides.'],
    ['Present together','Start presenting, then share the audience link.']
  ];
  const slides = {};
  for (const [i,[title,caption]] of pages.entries()) {
    const c=document.createElement('canvas'); c.width=1280; c.height=720; const g=c.getContext('2d');
    g.fillStyle=['#e8f5e8','#e9eef8','#f6eee3'][i]; g.fillRect(0,0,1280,720);
    g.strokeStyle=['#3e7964','#5973a1','#bc7955'][i]; g.lineWidth=4;
    for(let j=0;j<12;j++){g.beginPath();g.arc(1150,83,110+j*26,0,2*Math.PI);g.stroke();}
    g.fillStyle='#203539';g.font='600 28px system-ui';g.fillText('SLIDECAST   /   SAMPLE DECK',74,94);
    g.font='600 76px system-ui';g.fillText(title,74,455);g.font='32px system-ui';g.fillText(caption,77,521);
    g.font='24px monospace';g.fillText('0'+(i+1)+' / 03',76,655);
    slides['p'+(i+1)]=encodeSlide(c,0.9);
  }
  return {manifest:{id:'slidecast-sample-v1',title:'Slidecast sample deck',format:'DEMO',count:3},slides};
}
export function validatePublicSlide(image) {
  return typeof image==='string' && image.length<=LIMITS.encoded && /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(image);
}
export { validManifest };
