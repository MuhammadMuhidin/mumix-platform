import {defineConfig} from '@playwright/test';
if(process.env.PRODUCT_TEST_ONLY!=='1'||!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(process.env.PRODUCT_TEST_ORIGIN||''))throw Error('Disposable loopback laundry stack required');
export default defineConfig({testDir:'tests/e2e',use:{baseURL:process.env.PRODUCT_TEST_ORIGIN,headless:true},workers:1,retries:0});
