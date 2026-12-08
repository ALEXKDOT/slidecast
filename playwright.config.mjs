import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'tests/browser', workers:2, timeout:30000,
  use:{baseURL:'http://127.0.0.1:4173', browserName:'chromium'},
  webServer:{command:'node scripts/serve.mjs',url:'http://127.0.0.1:4173',reuseExistingServer:false}
});
