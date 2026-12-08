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
 await page.setViewportSize({width:375,height:780});await page.goto('/');await page.getByRole('button',{name:'Try a sample deck'}).click();
 await expect(page.getByRole('img',{name:/slide 1 of 3/})).toBeVisible();
 await page.locator('input[type=file]').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('sample')});
 await expect(page.getByRole('alert')).toContainText('Choose a PDF');await expect(page.getByRole('img',{name:/slide 1 of 3/})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
