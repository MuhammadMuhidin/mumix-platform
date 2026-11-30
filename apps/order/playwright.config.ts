import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:"./tests/e2e",workers:1,retries:0,timeout:120000,expect:{timeout:15000},use:{baseURL:"http://localhost:3140",browserName:"chromium",trace:"retain-on-failure",viewport:{width:390,height:844}}});
