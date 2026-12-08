import {test,expect} from '@playwright/test';
import {resolve} from 'node:path';
for(const [file,format] of [['two-pages.pdf','PDF'],['two-slides.pptx','PPTX']]) {
 test('imports and navigates '+format+' locally',async({page})=>{
   await page.goto('/?presenter=1');await page.locator('input[type=file]').setInputFiles(resolve('tests/fixtures',file));
   const image=page.getByRole('img',{name:file+', slide 1 of 2'});await expect(image).toBeVisible();
   const first=await image.getAttribute('src');await page.getByRole('button',{name:'Next slide'}).click();
   await expect(page.getByRole('img',{name:file+', slide 2 of 2'})).not.toHaveAttribute('src',first);
   await expect(page.getByRole('button',{name:'Start presenting'})).toBeDisabled();
 });
}
test('one local deck survives a failed replacement and fits narrow screens',async({page})=>{
 await page.setViewportSize({width:375,height:780});await page.goto('/?presenter=1');await page.getByRole('button',{name:'Try a sample deck'}).click();
 await expect(page.getByRole('img',{name:/slide 1 of 3/})).toBeVisible();
 await page.locator('input[type=file]').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('sample')});
 await expect(page.getByRole('alert')).toContainText('Choose a PDF');await expect(page.getByRole('img',{name:/slide 1 of 3/})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for (const fallback of ['jpeg','png']) {
 test('sample and uploaded slides work with a '+fallback+' canvas encoder',async({page})=>{
   await page.addInitScript(preferred=>{
     const encode=HTMLCanvasElement.prototype.toDataURL;
     HTMLCanvasElement.prototype.toDataURL=function(type,quality) {
       if (type==='image/webp' || (preferred==='png' && type==='image/jpeg')) return encode.call(this,'image/png');
       return encode.call(this,type,quality);
     };
   },fallback);
   await page.goto('/?presenter=1');
   await page.getByRole('button',{name:'Try a sample deck'}).click();
   const prefix=new RegExp('^data:image/'+fallback+';base64,');
   await expect(page.getByRole('img',{name:/Slidecast sample deck, slide 1 of 3/})).toHaveAttribute('src',prefix);
   await page.locator('input[type=file]').setInputFiles(resolve('tests/fixtures/two-pages.pdf'));
   await expect(page.getByRole('img',{name:/two-pages.pdf, slide 1 of 2/})).toHaveAttribute('src',prefix);
 });
}
