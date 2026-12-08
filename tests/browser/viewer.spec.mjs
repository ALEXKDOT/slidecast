import {test, expect} from '@playwright/test';

const button = (page, name) => page.getByRole('button', {name, exact: true});

async function simulateRoom(page, hasDeck) {
  // Feed the same subscriptions and reads as the remote SDK without touching the public room.
  await page.route('**/firebase-config.json', route => route.fulfill({
    json: {databaseURL:'test', apiKey:'test', projectId:'test', authDomain:'test'}
  }));
  await page.route('**/firebase-app.js', route => route.fulfill({
    contentType:'text/javascript', body:'export function initializeApp() { return {}; }'
  }));
  await page.route('**/firebase-database.js', route => route.fulfill({
    contentType:'text/javascript', body:`
      const listeners = new Map();
      const canvas = document.createElement('canvas');
      canvas.width = 160; canvas.height = 90;
      const slide = canvas.toDataURL();
      const manifest = ${hasDeck ? JSON.stringify({id:'test', title:'Shared slides', format:'PDF', count:3}) : 'null'};
      const owner = {clientId:'desk', sessionId:'lease', schemaVersion:1};
      let revision = 0;
      function state(page) {
        return {...owner, revision:++revision, updatedAt:Date.now(),
          siteStateJson:JSON.stringify({deckId:'test', slide:page, zoom:1}),
          vertical:{anchorId:'slide-'+page, fallbackRatio:0, progress:0}, scrollAreasJson:'{"stage":{"x":0,"y":0}}'};
      }
      const values = {
        '.info/connected':true, '.info/serverTimeOffset':0, 'deck/manifest':manifest,
        meta:manifest && {schemaVersion:1, presenterClientId:'desk', sessionId:'lease', active:true, endedAt:0, heartbeatAt:Date.now()},
        state:manifest && state(2), 'deck/slides/p1':slide, 'deck/slides/p2':slide, 'deck/slides/p3':slide
      };
      export function getDatabase() { return {}; }
      export function ref(db, path) { return path.replace('presentations/main/', ''); }
      export function get(path) { return {val:() => values[path]}; }
      export function onValue(path, callback) {
        listeners.set(path, callback); callback(get(path)); return () => listeners.delete(path);
      }
      window.advanceSharedSlide = page => {
        values.state=state(page); listeners.get('state')(get('state'));
      };
      window.showLaser = () => {
        values.pointer={...owner, sequence:1, xRatio:.25, yRatio:.75, visible:true, updatedAt:Date.now()};
        listeners.get('pointer')(get('pointer'));
      };
    `
  }));
}

async function expectSlideFitsScreen(page) {
  await expect.poll(() => page.locator('.image-frame img').evaluate(img => {
    const stage = img.closest('.stage').getBoundingClientRect();
    const rect = img.getBoundingClientRect();
    const scale = Math.min(stage.width/img.naturalWidth, stage.height/img.naturalHeight);
    return Math.abs(stage.width-innerWidth) < 2 && innerHeight-stage.height <= 46 &&
      Math.abs(rect.width-scale*img.naturalWidth) < 2 && Math.abs(rect.height-scale*img.naturalHeight) < 2 &&
      rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth+1 && rect.bottom <= innerHeight+1;
  })).toBe(true);
}

test('empty audience room waits for the presenter and ignores file drops', async ({page}) => {
  await simulateRoom(page, false);
  await page.goto('/');
  await expect(page.getByText('Waiting for presenter', {exact:true})).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.locator('input[type=file], aside, a[href*="presenter"]')).toHaveCount(0);
  await page.locator('.content').evaluate(content => {
    const data = new DataTransfer();
    data.items.add(new File(['invalid deck'], 'new.pdf', {type:'application/pdf'}));
    content.dispatchEvent(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer:data}));
  });
  await expect(page.getByText('Waiting for a presentation')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('live audience can enter native fullscreen, follow, explore and rejoin', async ({page}) => {
  await simulateRoom(page, true);
  await page.goto('/');
  await expect(page.getByRole('img', {name:'Shared slides, slide 2 of 3'})).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Following presenter');
  await expect(page.getByRole('button')).toHaveCount(2);
  await expect(page.locator('input[type=file], aside')).toHaveCount(0);
  await button(page,'Enter fullscreen').click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expectSlideFitsScreen(page);
  await page.evaluate(() => window.advanceSharedSlide(3));
  await expect(page.getByRole('img', {name:'Shared slides, slide 3 of 3'})).toBeVisible();
  await page.evaluate(() => window.showLaser());
  await expect(page.locator('.laser-dot')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.counter')).toHaveText('3 / 3');
  await button(page,'Explore locally').click();
  await button(page,'Previous slide').click();
  await expect(page.locator('.counter')).toHaveText('2 / 3');
  await expect(page.getByText('Replace file')).toHaveCount(0);
  await button(page,'Rejoin presenter').click();
  await expect(page.locator('.counter')).toHaveText('3 / 3');
  await page.evaluate(() => document.exitFullscreen());
  await expect(button(page,'Enter fullscreen')).toBeVisible();
  await expect(page.getByRole('status')).toBeVisible();
});

test('presenter fullscreen fits a landscape and portrait viewport when native fullscreen is denied', async ({page}) => {
  await page.route('**/firebase-config.json', route => route.fulfill({json:{}}));
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error('Unavailable in this browser'));
  });
  await page.setViewportSize({width:900, height:480});
  await page.goto('/?presenter=1');
  await page.getByRole('button', {name:'Try a sample deck'}).click();
  await button(page,'Enter fullscreen').click();
  await expect(page.locator('aside')).toBeHidden();
  await expectSlideFitsScreen(page);
  await page.setViewportSize({width:375, height:780});
  await expectSlideFitsScreen(page);
  await button(page,'Next slide').click();
  await expect(page.locator('.counter')).toHaveText('2 / 3');
  await page.keyboard.press('Escape');
  await expect(button(page,'Replace file')).toBeVisible();
  await button(page,'Enter fullscreen').click();
  await button(page,'Exit fullscreen').click();
  await expect(button(page,'Enter fullscreen')).toBeVisible();
});
