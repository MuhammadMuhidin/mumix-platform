import {test,expect,type APIResponse,type Page} from "@playwright/test";
import {randomBytes,randomUUID} from "node:crypto";
import sharp from "sharp";
import {performance} from "node:perf_hooks";
const password=()=>randomBytes(24).toString("hex");
async function issuedPassword(page:import("@playwright/test").Page){
 const region=page.getByRole("region",{name:"Kata sandi sementara"});await expect(region).toBeVisible();
 await region.getByRole("button",{name:"Tampilkan",exact:true}).click();
 const credential=await region.getByText(/^[0-9a-f]{64}$/).textContent();expect(credential).toMatch(/^[0-9a-f]{64}$/);
 await region.getByRole("button",{name:"Tutup",exact:true}).click();return credential!;
}
function successfulAction(response:Pick<APIResponse,"headers"|"status"|"url">){
 const headers=response.headers();
 // The Next.js action header carries a navigation mode after the destination URL.
 const redirect=headers["x-action-redirect"]?.replace(/;(?:push|replace)$/,"")??headers.location;
 if(!redirect||response.status()<200||response.status()>=400)return false;
 const url=new URL(redirect,response.url());
 return url.origin===new URL(response.url()).origin&&url.searchParams.get("success")==="1"&&!url.searchParams.has("error");
}
async function login(page:Page,user:string,pass:string){
 await page.goto("/login");
 await page.getByLabel("Nama pengguna",{exact:true}).fill(user);
 await page.getByLabel("Kata sandi",{exact:true}).fill(pass);
 await page.getByRole("button",{name:"Masuk",exact:true}).click();
}
async function change(page:Page,old:string,next:string){
 await expect(page).toHaveURL(/\/change-password/);
 await expect(page.locator(".mumix-auth-card")).toBeVisible();
 await inspectPage(page,"change-password");
 await expect(page.getByLabel("Kata sandi saat ini",{exact:true})).toHaveCount(0);
 // Reusing the temporary password must still be rejected by the server.
 await page.getByLabel("Kata sandi baru",{exact:true}).fill(old);
 await page.getByLabel("Ulangi kata sandi",{exact:true}).fill(old);
 await page.getByRole("button",{name:"Simpan kata sandi"}).click();
 await expect(page.getByRole("alert").filter({hasText:"Kata sandi tidak valid"})).toBeVisible();
 for(const [label,value] of [["Kata sandi baru",next],["Ulangi kata sandi",next]]){
  const field=page.getByLabel(label,{exact:true});
  await expect(field).toHaveAttribute("type","password");
  await field.fill(value);
  const before=await field.boundingBox();
  await page.getByRole("button",{name:"Tampilkan "+label.toLowerCase(),exact:true}).click();
  expect(await field.boundingBox()).toEqual(before);
  await expect(field).toHaveAttribute("type","text");
  await expect(field).toHaveValue(value);
  await expect(page).toHaveURL(/\/change-password/);
  await page.getByRole("button",{name:"Sembunyikan "+label.toLowerCase(),exact:true}).click();
  await expect(field).toHaveAttribute("type","password");
  await expect(field).toHaveValue(value);
 }
 await noHorizontalOverflow(page);
 await page.getByRole("button",{name:"Simpan kata sandi"}).click();
 await expect(page).toHaveURL(/\/dashboard/);
}
async function noHorizontalOverflow(page:Page,context=""){await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),{message:context||"Page fits the viewport"}).toBeLessThanOrEqual(1);}
const viewports=[{width:360,height:800},{width:390,height:844},{width:768,height:1024},{width:1440,height:900}];
async function inspectPage(page:Page,label:string){
 const original=page.viewportSize();
 for(const viewport of viewports){
  await page.setViewportSize(viewport);
  await noHorizontalOverflow(page);
  await page.screenshot({path:test.info().outputPath(label+"-"+viewport.width+".jpg"),type:"jpeg",quality:68});
 }
 if(original)await page.setViewportSize(original);
}
function section(page:Page,title:string){return page.locator("section").filter({has:page.getByRole("heading",{name:title,exact:true})});}
test("account menu does not shift the dashboard header when opened or closed",async({page})=>{
 const admin=process.env.E2E_ADMIN_USERNAME,secret=process.env.E2E_ADMIN_PASSWORD;
 if(!admin||!secret)throw Error("Run tests/e2e/run.sh on a disposable stack.");
 await login(page,admin,secret);
 await expect(page).toHaveURL(/\/admin/);
 const trigger=page.getByLabel("Buka menu akun");
 const popover=page.locator(".mumix-dashboard-account-popover");
 const geometry=()=>page.locator(".mumix-dashboard-bar").evaluate(el=>{
  const parts=[el,el.querySelector(".mumix-dashboard-brand"),el.querySelector(".mumix-dashboard-account>summary"),document.querySelector(".mumix-dashboard-grid")];
  return parts.flatMap(part=>{
   if(!part)throw Error("Missing dashboard layout element");
   const {x,y,width,height}=part.getBoundingClientRect();
   return [x,y,width,height];
  });
 });
 for(const size of viewports){
  await page.setViewportSize(size);
  await expect(trigger).toBeVisible();
  const before=await geometry();
  const shift=async()=>Math.max(...(await geometry()).map((value,i)=>Math.abs(value-before[i])));
  await trigger.click();
  await expect(popover).toBeVisible();
  await expect(popover.getByRole("button",{name:"Keluar"})).toBeVisible();
  await expect.poll(shift).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(popover).not.toBeVisible();
  await expect.poll(shift).toBeLessThanOrEqual(1);
  await noHorizontalOverflow(page);
 }
});
test("admin content fills shared dashboard at mobile and desktop widths",async({page})=>{
 test.setTimeout(90000);
 const admin=process.env.E2E_ADMIN_USERNAME,secret=process.env.E2E_ADMIN_PASSWORD;
 if(!admin||!secret)throw Error("Run tests/e2e/run.sh on a disposable stack.");
 await login(page,admin,secret);
 await expect(page).toHaveURL(/\/admin/);
 const sizes=[...viewports,{width:1920,height:1080}];
 for(const panel of ["ringkasan","pelanggan","aktivasi","paket","riwayat"]){
  await page.goto("/admin?bagian="+panel);
  const content=page.locator(".order-admin");
  await expect(content).toBeVisible();
  for(const size of sizes){
   await page.setViewportSize(size);
   await noHorizontalOverflow(page);
   await expect.poll(()=>content.evaluate(el=>{
    const shell=el.closest(".mumix-dashboard-content");
    if(!shell)throw Error("Missing shared dashboard content");
    const outer=shell.getBoundingClientRect(),inner=el.getBoundingClientRect(),style=getComputedStyle(shell);
    const left=outer.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft);
    const right=outer.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight);
    return Math.max(Math.abs(inner.left-left),Math.abs(inner.right-right));
   }),{message:panel+" at "+size.width+"px: admin must fill shared content area"}).toBeLessThanOrEqual(1);
  }
 }
});
test("admin modal stays within viewport with a persistent close action",async({page})=>{
 test.setTimeout(90000);
 const admin=process.env.E2E_ADMIN_USERNAME,secret=process.env.E2E_ADMIN_PASSWORD;
 if(!admin||!secret)throw Error("Run tests/e2e/run.sh on a disposable stack.");
 await login(page,admin,secret);
 await expect(page).toHaveURL(/\/admin/);
 await page.goto("/admin?bagian=paket");
 const trigger=page.getByRole("button",{name:"+ Buat paket",exact:true});
 const dialog=page.getByRole("dialog",{name:"Buat paket"});
 const close=dialog.getByRole("button",{name:"Tutup",exact:true});
 const body=dialog.locator(".order-admin-dialog-body");
 for(const size of [{width:320,height:568},{width:390,height:844},{width:667,height:375},{width:1440,height:900}]){
  await page.setViewportSize(size);
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(close).toBeInViewport();
  await expect.poll(()=>dialog.evaluate(el=>{
   const r=el.getBoundingClientRect();
   return Math.max(0,-r.left,-r.top,r.right-window.innerWidth,r.bottom-window.innerHeight);
  })).toBeLessThanOrEqual(1);
  await expect.poll(()=>dialog.evaluate(el=>{
   const r=el.getBoundingClientRect();
   return Math.max(Math.abs(r.left+r.width/2-window.innerWidth/2),Math.abs(r.top+r.height/2-window.innerHeight/2));
  })).toBeLessThanOrEqual(2);
  if(size.width<=704)await expect.poll(()=>dialog.evaluate(el=>window.innerWidth-el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(20);
  await expect.poll(()=>body.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).overflowY)).toBe("hidden");
  await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await expect(dialog.getByRole("button",{name:"Simpan paket",exact:true})).toBeInViewport();
  await expect(close).toBeInViewport();
  await close.click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await noHorizontalOverflow(page);
 }
});
test("admin activation, owner catalog, guest order, cashier conflict and paid receipt",async({browser,page})=>{
 test.setTimeout(240000);
 const browserErrors:string[]=[];
 function watch(page:Page){
  page.on("pageerror",error=>browserErrors.push(error.message));
  page.on("console",message=>{
   if(message.type()==="error"&&!message.text().startsWith("Failed to load resource:"))browserErrors.push(message.text());
  });
 }
 watch(page);
 const admin=process.env.E2E_ADMIN_USERNAME,secret=process.env.E2E_ADMIN_PASSWORD;
 if(!admin||!secret)throw Error("Run tests/e2e/run.sh on a disposable stack.");
 const suffix=randomBytes(5).toString("hex"),slug="e2e-"+suffix,owner="owner-"+suffix,cashier="cashier-"+suffix;
 const ownerPass=password(),cashPass=password();
 await login(page,admin,secret);await expect(page).toHaveURL(/\/admin/);await noHorizontalOverflow(page);
 await page.setViewportSize({width:390,height:844});
 await expect(page.getByLabel("Buka menu akun")).toBeVisible();
 await page.getByLabel("Buka menu akun").click();await expect(page.getByRole("button",{name:"Keluar"})).toBeVisible();await page.keyboard.press("Escape");
 await page.getByRole("button",{name:"Buka menu"}).click();
 await expect(page.getByRole("dialog",{name:"Menu utama"}).getByRole("link")).toHaveCount(5);
 await page.getByRole("dialog",{name:"Menu utama"}).getByRole("link",{name:"Paket langganan",exact:true}).click();
 await expect(page).toHaveURL(/bagian=paket/);await expect(page.getByRole("heading",{name:"Aktifkan outlet"})).toHaveCount(0);
 await inspectPage(page,"admin");
 await page.getByRole("button",{name:"+ Buat paket",exact:true}).click();
 const plan=page.getByRole("dialog",{name:"Buat paket"});
 await plan.getByLabel("Nama",{exact:true}).fill("Paket E2E "+suffix);
 await plan.getByLabel("Durasi (hari)").fill("30");await plan.getByLabel("Harga jual (rupiah)").fill("50000");
 await plan.getByLabel("Harga normal (opsional)").fill("60000");
 await plan.getByLabel("Paket unggulan").check();
 await plan.getByRole("button",{name:"Simpan paket"}).click();
 await expect(page.getByRole("status").filter({hasText:"Perubahan tersimpan."})).toBeVisible();
 await page.goto("/");
 const card=page.locator(".mumix-subscription-card").filter({has:page.getByRole("heading",{name:"Paket E2E "+suffix,exact:true})});
 await expect(card.locator("del")).toHaveText("Rp60.000");
 await expect(card.getByText("Rp50.000",{exact:true})).toBeVisible();
 await expect(card.getByText("Hemat 16,7%")).toBeVisible();
 await expect(card.getByText("Paket unggulan")).toBeVisible();
 const originalViewport=page.viewportSize();
 await page.setViewportSize({width:390,height:844});
 expect(await page.locator('.mumix-subscription-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
 if(originalViewport) await page.setViewportSize(originalViewport);
 await card.getByRole('button',{name:'Lihat detail yang didapat'}).click();
 const details=page.getByRole('dialog',{name:'Detail yang didapat'});
 await expect(details.getByRole('heading',{name:'Fitur Mumix Order'})).toBeVisible();
 await expect(details.getByRole('button')).toHaveCount(1);
 await details.getByRole('button',{name:'Tutup',exact:true}).click();
 await expect(details).not.toBeVisible();
 await expect(card.getByRole('button',{name:'Lihat detail yang didapat'})).toBeFocused();
 await card.getByRole('button',{name:'Lihat detail yang didapat'}).click();
 await page.keyboard.press('Escape');
 await expect(details).not.toBeVisible();
 await expect(card.getByRole('button',{name:'Lihat detail yang didapat'})).toBeFocused();
 await expect(card.locator('.mumix-subscription-cta').first()).toBeVisible();
 await expect(card.locator('.mumix-subscription-cta').first()).toHaveCSS('border-radius','11px');
 const choose=card.getByRole('link',{name:'Pilih paket'});
 if(await choose.count()){
  const href=await choose.getAttribute('href');
  const url=new URL(href!);
  expect(url.hostname).toBe('wa.me');
  const message=url.searchParams.get('text');
  expect(message).toContain('Mumix Order');
  expect(message).toContain('Paket: ');
  expect(message).toMatch(/Durasi: \d+ hari/);
  expect(message).toContain('Harga: Rp50.000');
  expect(message).toContain('Harga normal: Rp60.000');
  expect(message).toContain('Hemat: 16,7%');
 } else {
  await expect(card.getByRole('button',{name:'Pilih paket'})).toBeDisabled();
  await expect(card).toContainText('Pemesanan WhatsApp belum tersedia.');
 }

 await page.goto("/admin?bagian=aktivasi");
 const activate=section(page,"Aktifkan outlet");
 await activate.locator("select[name=planId]").selectOption({label:"Paket E2E "+suffix+" · Rp50.000"});
 await activate.getByLabel("Nama outlet").fill("Outlet E2E");
 const slugField=activate.getByLabel("Slug permanen",{exact:true});
 await slugField.fill("invalid--slug");
 expect(await slugField.evaluate((input:HTMLInputElement)=>input.validity.patternMismatch)).toBe(true);
 await slugField.fill(slug);
 expect(await slugField.evaluate((input:HTMLInputElement)=>input.validity.patternMismatch)).toBe(false);
 await activate.getByLabel("Username pemilik").fill(owner);
 
 await activate.getByLabel("Pembayaran langganan telah diterima").check();
 await expect(activate.getByRole("button",{name:"Buat akun dan aktifkan"})).toBeEnabled();
 expect(await activate.locator("form").evaluate((form:HTMLFormElement)=>form.checkValidity())).toBe(true);
 await activate.getByRole("button",{name:"Buat akun dan aktifkan"}).click();
 await expect(activate.getByRole("status")).toHaveText("Perubahan tersimpan.");
 const ownerTemp=await issuedPassword(page);await page.goto("/admin?bagian=pelanggan");await expect(page.getByText(slug+" · "+owner)).toBeVisible();
 const ownerContext=await browser.newContext({baseURL:"http://localhost:3140",viewport:{width:390,height:844}}),ownerPage=await ownerContext.newPage();
 watch(ownerPage);
 await login(ownerPage,owner,ownerTemp);await change(ownerPage,ownerTemp,ownerPass);
 // A normal authenticated session cannot change password without its current password.
 await ownerPage.getByLabel("Buka menu akun").click();
 await ownerPage.getByRole("link",{name:"Ganti kata sandi",exact:true}).click();
 await expect(ownerPage).toHaveURL(/\/change-password$/);
 const passwordCard=ownerPage.locator('.mumix-auth-card');
 await expect(passwordCard.getByRole('button',{name:'Simpan kata sandi',exact:true})).toBeVisible();
 await expect(passwordCard.getByRole('button',{name:'Keluar',exact:true})).toHaveCount(0);
 await expect(passwordCard.getByRole('link',{name:'Batal',exact:true})).toBeVisible();
 await passwordCard.getByRole("link",{name:"Batal",exact:true}).click();
 await expect(ownerPage).toHaveURL(/\/dashboard$/);
 await ownerPage.goto("/change-password");
 const currentPassword=ownerPage.getByLabel("Kata sandi saat ini",{exact:true});
 await expect(currentPassword).toBeVisible();
 await currentPassword.evaluate(input=>{(input as HTMLInputElement).disabled=true;});
 const unauthorizedPassword=password();
 await ownerPage.getByLabel("Kata sandi baru",{exact:true}).fill(unauthorizedPassword);
 await ownerPage.getByLabel("Ulangi kata sandi",{exact:true}).fill(unauthorizedPassword);
 await ownerPage.getByRole("button",{name:"Simpan kata sandi"}).click();
 await expect(ownerPage.getByRole("alert").filter({hasText:"Kata sandi tidak valid"})).toBeVisible();
 await ownerPage.goto("/dashboard");
 await inspectPage(ownerPage,"dashboard");
 const onboarding=ownerPage.getByRole("region",{name:"Siapkan outlet Anda"});
 await expect(onboarding).toBeVisible();
 await expect(onboarding.getByText("Buat kategori menu")).toBeVisible();
 await expect(onboarding.getByRole("progressbar")).toHaveAttribute("max","6");
 await expect(ownerPage.getByText("Total pembayaran hari ini")).toBeVisible();
 await ownerPage.goto("/dashboard/manage");
 await expect(ownerPage.locator(".owner-operational-grid a")).toHaveCount(8);
 await ownerPage.goto("/dashboard/manage?bagian=kategori");await noHorizontalOverflow(ownerPage);
 await ownerPage.getByRole("button",{name:"Buka menu"}).click();await expect(ownerPage.getByRole("dialog").getByRole("link",{name:"Laporan"})).toBeVisible();await ownerPage.keyboard.press("Escape");
 const category=section(ownerPage,"Kategori");
 await category.getByRole("button",{name:"+ Tambah kategori",exact:true}).click();
 await category.getByLabel("Nama kategori").fill("Makanan");await category.getByRole("button",{name:"Tambah kategori",exact:true}).click();
 await expect(category.getByText("Makanan",{exact:true})).toBeVisible();
 await ownerPage.goto("/dashboard");
 await expect(onboarding.locator("li").filter({hasText:"Buat kategori menu"})).toContainText("Selesai");
 await ownerPage.goto("/dashboard/manage?bagian=menu");
 const menu=section(ownerPage,"Menu");
 await menu.getByRole("button",{name:"+ Tambah menu",exact:true}).click();
 await menu.getByLabel("Nama menu").fill("Nasi Goreng");await menu.getByLabel("Harga (Rp)",{exact:true}).first().fill("20000");await menu.getByRole("button",{name:"Tambah menu",exact:true}).click();
 await expect(menu.getByText(/Nasi Goreng · Rp20.000/)).toBeVisible();
 const availability=menu.getByRole("switch",{name:"Tersedia",exact:true});
 await expect(availability).toHaveAttribute("aria-checked","true");
 await availability.click();await expect(availability).toHaveAttribute("aria-checked","false");
 await availability.click();await expect(availability).toHaveAttribute("aria-checked","true");
 await ownerPage.goto("/dashboard/manage?bagian=meja");
 const tables=section(ownerPage,"Meja");
 await tables.getByRole("button",{name:"+ Tambah meja",exact:true}).click();
 await tables.getByLabel("Nama meja",{exact:true}).fill("Meja 01");await tables.getByRole("button",{name:"Tambah meja",exact:true}).click();
 await tables.locator("article").filter({hasText:"Meja 01"}).getByRole("button",{name:"Pengaturan meja"}).click();
 const qr=await tables.getByRole("link",{name:"Buka tautan pemesanan"}).getAttribute("href");
 expect(qr).toMatch(new RegExp("/"+slug+"/t/[0-9a-f]{64}"));
 await tables.getByRole("link",{name:"Cetak QR"}).click();
 await expect(ownerPage.getByRole("img",{name:"QR pemesanan meja"})).toBeVisible();
 await inspectPage(ownerPage,"table-qr");
 await ownerPage.goto("/dashboard/manage?bagian=meja");
 await tables.getByRole("button",{name:"+ Tambah meja",exact:true}).click();
 await tables.getByLabel("Nama meja",{exact:true}).fill("Meja 02");
 await tables.getByRole("button",{name:"Tambah meja",exact:true}).click();
 const otherTableSummary=tables.locator("article").filter({hasText:"Meja 02"}).getByRole("button",{name:"Pengaturan meja"});
 await otherTableSummary.click();
 const otherTableToken=(await ownerPage.getByRole("dialog",{name:"Pengaturan Meja 02"}).getByRole("link",{name:"Buka tautan pemesanan"}).getAttribute("href"))?.split("/").at(-1);
 expect(otherTableToken).toMatch(/^[0-9a-f]{64}$/);
 await inspectPage(ownerPage,"manage");
 await ownerPage.goto("/dashboard/manage?bagian=jadwal");
 const hours=section(ownerPage,"Jadwal mingguan");
 // Edit separate weekdays without navigation or losing their draft values.
 const monday=hours.getByRole("region",{name:"Senin",exact:true});
 const tuesday=hours.getByRole("region",{name:"Selasa",exact:true});
 await monday.getByLabel("Status Senin").selectOption("custom");
 await monday.getByLabel("Jam buka Senin").fill("10:00");
 await monday.getByLabel("Jam tutup Senin").fill("22:00");
 await tuesday.getByLabel("Status Selasa").selectOption("full");
 await expect(monday.getByText("Tersimpan",{exact:true})).toBeVisible();
 await expect(tuesday.getByText("Tersimpan",{exact:true})).toBeVisible();
 await expect(monday.getByLabel("Jam buka Senin")).toHaveValue("10:00");
 await expect(monday.getByLabel("Jam tutup Senin")).toHaveValue("22:00");
 await ownerPage.reload();
 await expect(monday.getByLabel("Jam buka Senin")).toHaveValue("10:00");
 await expect(monday.getByLabel("Jam tutup Senin")).toHaveValue("22:00");
 await expect(tuesday.getByLabel("Status Selasa")).toHaveValue("full");
 // A stale session cannot silently replace the already-saved weekday.
 const stale=await ownerPage.request.patch("/api/operating-hours",{headers:{origin:"http://localhost:3140"},data:{weekday:1,expected:{mode:"closed",open:540,close:1260},value:{mode:"custom",open:480,close:1080}}});
 expect(stale.status()).toBe(409);
 expect((await stale.json()).value).toEqual({mode:"custom",open:600,close:1320});
 // Today's local weekday can differ from runner time. Configure all days.
 for(const day of ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"]){
  const region=hours.getByRole("region",{name:day,exact:true});
  await region.getByLabel("Status "+day).selectOption("full");
  await expect(region.getByText("Tersimpan",{exact:true})).toBeVisible();
 }
 await ownerPage.reload();
 for(const day of ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"])await expect(hours.getByLabel("Status "+day)).toHaveValue("full");
 await ownerPage.goto("/dashboard/manage?bagian=kasir");
 const cash=section(ownerPage,"Akun kasir");
 await cash.getByRole("button",{name:"+ Buat kasir",exact:true}).click();
 await cash.getByLabel("Username",{exact:true}).fill(cashier);await cash.getByRole("button",{name:"Buat kasir",exact:true}).click();
 const cashTemp=await issuedPassword(ownerPage);await ownerPage.goto("/dashboard/manage?bagian=kasir");await expect(cash.getByText(cashier,{exact:true})).toBeVisible();
 const guestContext=await browser.newContext({baseURL:"http://localhost:3140",viewport:{width:390,height:844}}),guest=await guestContext.newPage();
 watch(guest);
 const base="http://localhost:3140";
 const noQr=await guest.goto(base+"/"+slug);expect(noQr?.status()).toBe(404);
 await guest.goto(base+qr);await expect(guest.getByRole("heading",{name:"Outlet E2E"})).toBeVisible();await noHorizontalOverflow(guest);
 await guest.getByRole("group",{name:"Kategori menu"}).getByRole("button",{name:"Makanan"}).click();
 await expect(guest.getByRole("heading",{name:"Nasi Goreng"})).toBeVisible();
 await guest.getByRole("button",{name:"Tambah",exact:true}).click();await expect(guest.getByRole("heading",{name:"Total Rp20.000"})).toBeVisible();
 await expect(guest.getByRole("link",{name:/Lihat keranjang/})).toBeVisible();
 // The QR dock stays available while browsing without covering the cart at the bottom.
 for(const [width,fontSize] of [[320,""],[390,""],[600,""],[320,"150%"]] as const){
  await guest.setViewportSize({width,height:650});
  await guest.evaluate(size=>{document.documentElement.style.fontSize=size;},fontSize);
  await noHorizontalOverflow(guest,`QR cart fits ${width}px at ${fontSize||"100%"} text size`);
  await guest.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await expect(guest.getByRole("link",{name:/Lihat keranjang/})).toBeInViewport({ratio:1});
  await guest.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
  const gap=()=>guest.evaluate(()=>{
   const summary=document.querySelector(".cart-summary")!.getBoundingClientRect();
   const dock=document.querySelector(".cart-jump")!.getBoundingClientRect();
   return dock.top-summary.bottom;
  });
  await expect.poll(gap).toBeGreaterThanOrEqual(4);
  await expect.poll(gap).toBeLessThanOrEqual(24);
  await expect(guest.getByRole("button",{name:"Buat pesanan",exact:true})).toBeInViewport();
 }
 await guest.evaluate(()=>document.documentElement.style.removeProperty("font-size"));
 await guest.setViewportSize({width:390,height:844});
 const secondTab=await guestContext.newPage();
 watch(secondTab);
 await secondTab.goto(base+qr);
 await secondTab.getByRole("button",{name:"Tambah jumlah Nasi Goreng"}).click();
await expect(guest.getByRole("heading",{name:"Total Rp40.000"})).toBeVisible();
 await guest.getByRole("button",{name:"Kurangi Nasi Goreng"}).click();await expect(guest.getByRole("heading",{name:"Total Rp20.000"})).toBeVisible();
 await expect(secondTab.getByRole("heading",{name:"Total Rp20.000"})).toBeVisible();
 await inspectPage(guest,"table-cart");
 // Legacy receipt shortcuts are removed, without deleting an in-progress cart.
 await guest.evaluate(()=>{
  const draftKey=Object.keys(localStorage).find(k=>k.startsWith("mumix-order:cart:")&&!k.endsWith(":last"));
  if(!draftKey)throw Error("Expected persisted cart");
  localStorage.setItem(draftKey+":last","a".repeat(64));
  localStorage.setItem("mumix-order:cart:legacy:other-table:last","b".repeat(64));
 });
 await guest.reload();await expect(guest.getByRole("heading",{name:"Keranjang (1)"})).toBeVisible();
 await expect(guest.getByRole("button",{name:"Lihat pesanan terakhir",exact:true})).toHaveCount(0);
 await expect.poll(()=>guest.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("mumix-order:cart:")&&k.endsWith(":last")))).toEqual([]);
 await guest.getByLabel("Nama panggilan (opsional)").fill("Tamu E2E");
 const submitted=guest.waitForRequest(r=>r.url().endsWith("/api/orders")&&r.method()==="POST");
 await guest.getByRole("button",{name:"Buat pesanan"}).click();await expect(guest).toHaveURL(/\/receipt\/[0-9a-f]{64}/);
 await expect(guest.getByRole("heading",{name:"Menunggu pembayaran"})).toBeVisible();
 await expect(secondTab.getByRole("heading",{name:"Keranjang (0)"})).toBeVisible();
 await secondTab.reload();
 await expect(secondTab.getByRole("heading",{name:"Keranjang (0)"})).toBeVisible();
 await expect(secondTab.getByLabel("Nama panggilan (opsional)")).toHaveValue("");
 await expect(secondTab.getByRole("button",{name:"Lihat pesanan terakhir",exact:true})).toHaveCount(0);
 expect(await secondTab.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("mumix-order:cart:")&&k.endsWith(":last")))).toEqual([]);
 const originalRequest=await submitted;
 const originalResponse=await originalRequest.response();
 expect(originalResponse?.ok()).toBe(true);
 const originalOrder=await originalResponse!.json();
 const original=originalRequest.postDataJSON();
 const post=(data:typeof original)=>guest.request.post("/api/orders",{headers:{origin:base},data});
 const newOrder=(guestName:string,token=original.token)=>post({...original,token,order:{...original.order,guestName,requestKey:randomUUID(),receiptToken:randomBytes(32).toString("hex")}});
 const changeMenuPrice=async(price:string,formatted:string)=>{
  await ownerPage.goto("/dashboard/manage?bagian=menu");
 const menuCard=menu.locator("article").filter({hasText:"Nasi Goreng"});
  await menuCard.getByRole("link",{name:"Edit menu"}).click();
  const editMenu=menu.locator("form").filter({has:ownerPage.getByRole("button",{name:"Simpan menu",exact:true})});
  await editMenu.getByLabel("Harga (Rp)").fill(price);
  await editMenu.getByRole("button",{name:"Simpan menu",exact:true}).click();
  await expect(menu.getByRole("heading",{name:"Nasi Goreng · "+formatted})).toBeVisible();
 };
 await changeMenuPrice("25000","Rp25.000");
 expect((await newOrder("Harga lama")).status()).toBe(409);
 // Previously committed retries must retain the confirmed price.
 const replay=await Promise.all([post(original),post(original)]);
 for(const response of replay)expect(response.ok()).toBeTruthy();
 for(const response of replay)expect(await response.json()).toEqual(originalOrder);
 // Reload to verify the persisted receipt, not the page rendered before the retries.
 await guest.reload();
 const receiptTotal=guest.locator(".order-receipt-pair").filter({has:guest.locator("dt").filter({hasText:/^Total$/})}).locator("dd");
 await expect(receiptTotal).toBeVisible();
 await expect(receiptTotal).toHaveText("Rp20.000");
 await changeMenuPrice("20000","Rp20.000");
 const independent=await Promise.all(Array.from({length:4},(_,i)=>newOrder("Meja bersama "+i)));
 for(const response of independent)expect(response.ok()).toBeTruthy();
 expect(new Set(await Promise.all(independent.map(async r=>(await r.json()).id))).size).toBe(4);
 await inspectPage(guest,"receipt-pending");
 const cashierContext=await browser.newContext({baseURL:"http://localhost:3140",viewport:{width:390,height:844}}),cashierPage=await cashierContext.newPage();
 watch(cashierPage);
 await login(cashierPage,cashier,cashTemp);await change(cashierPage,cashTemp,cashPass);
 await cashierPage.goto("/dashboard/orders/new");await inspectPage(cashierPage,"cashier-cart");
 await cashierPage.goto("/dashboard/orders");await inspectPage(cashierPage,"queue");
 await expect(cashierPage.getByRole("link",{name:"Hari ini",exact:true})).toHaveAttribute("aria-current","page");
 await cashierPage.getByRole("link",{name:"Kemarin",exact:true}).click();
 await expect(cashierPage.getByRole("link",{name:"Kemarin",exact:true})).toHaveAttribute("aria-current","page");
 await expect(cashierPage.getByRole("heading",{name:"Menunggu pembayaran"})).toBeVisible();
 await cashierPage.getByRole("link",{name:"Hari ini",exact:true}).click();
 const enableSound=cashierPage.getByRole("button",{name:"Aktifkan suara",exact:true});
 const disableSound=cashierPage.getByRole("button",{name:"Matikan suara",exact:true});
 await expect(enableSound).toHaveAttribute("aria-pressed","false");
 const soundButtonSize=async()=>{const bounds=await cashierPage.locator(".order-sound-toggle").boundingBox();if(!bounds)throw Error("Sound toggle missing");return {width:bounds.width,height:bounds.height};};
 const initialSoundSize=await soundButtonSize();
 await enableSound.click();
 await expect(disableSound).toHaveAttribute("aria-pressed","true");
 expect(await soundButtonSize()).toEqual(initialSoundSize);
 await cashierPage.reload();
 await expect(disableSound).toHaveAttribute("aria-pressed","true");
 expect(await soundButtonSize()).toEqual(initialSoundSize);
 await cashierPage.getByRole("link",{name:"← Dashboard"}).click();
 await cashierPage.getByRole("link",{name:/Buka antrean pesanan/}).click();
 await expect(disableSound).toHaveAttribute("aria-pressed","true");
 await disableSound.click();await expect(enableSound).toBeVisible();
 await cashierPage.reload();await expect(enableSound).toHaveAttribute("aria-pressed","false");
 expect(await soundButtonSize()).toEqual(initialSoundSize);
 await expect(cashierPage.getByRole("navigation",{name:"Menu utama"}).getByText("Laporan")).toHaveCount(0);
 const cancelId=(await independent[0].json()).id;
 await cashierPage.getByRole("link").filter({hasText:"Meja bersama 0"}).click();
 await cashierPage.getByLabel("Alasan pembatalan").fill("Pengunjung membatalkan pesanan");
 await cashierPage.getByRole("button",{name:"Batalkan pesanan",exact:true}).click();
 await expect(cashierPage).toHaveURL(/\/dashboard\/orders\?cancel=success$/);
 await expect(cashierPage.getByRole("status").filter({hasText:"Pesanan berhasil dibatalkan."})).toBeVisible();
 await expect(cashierPage.getByRole("link").filter({hasText:"Meja bersama 0"})).toHaveCount(0);
 await ownerPage.goto("/dashboard/orders/"+cancelId);
 await expect(ownerPage.getByRole("heading",{name:"Dibatalkan",exact:true})).toBeVisible();
 await cashierPage.getByRole("link").filter({hasText:"Tamu E2E"}).click();
 await cashierPage.getByRole("link",{name:"Ubah pesanan"}).click();await inspectPage(cashierPage,"edit");
 const editRequest=cashierPage.waitForRequest(r=>r.url().endsWith("/api/orders")&&r.method()==="POST");
 await cashierPage.getByLabel("Nama panggilan (opsional)").fill("Tamu E2E diperbarui");
 await cashierPage.getByRole("button",{name:"Simpan perubahan"}).click();
 await expect(cashierPage).toHaveURL(/\/dashboard\/orders\/[a-f0-9-]{36}$/);
 const edit=(await editRequest).postDataJSON();
 const retryEdit=await Promise.all([1,2].map(()=>cashierPage.request.post("/api/orders",{headers:{origin:base},data:edit})));
 for(const response of retryEdit)expect(response.ok()).toBeTruthy();
 const changedEdit=await cashierPage.request.post("/api/orders",{headers:{origin:base},data:{...edit,order:{...edit.order,guestName:"Data berbeda"}}});
 expect(changedEdit.status()).toBe(409);
 await cashierPage.getByRole("button",{name:"Proses pembayaran"}).click();
 await expect(cashierPage.getByRole("button",{name:"Mulai penerimaan uang"})).toBeVisible();
 await ownerPage.goto(cashierPage.url().split("?")[0]);await expect(ownerPage.getByText("Pesanan sedang diproses kasir lain.")).toBeVisible();
 await cashierPage.getByLabel("Rincian telah disetujui pengunjung dan seluruh menu tersedia.").check();
 await cashierPage.getByRole("button",{name:"Mulai penerimaan uang"}).click();
 await inspectPage(cashierPage,"collection");
 await cashierPage.getByLabel("Uang diterima (Rp)").fill("50000");
 await expect(cashierPage.getByText("Kembalian Rp30.000")).toBeVisible();
 await cashierPage.getByLabel("Dana telah diterima dan transaksi tidak dapat dibatalkan.").check();
 const checkoutPath=new URL(cashierPage.url()).pathname;
 const checkoutRoute=(url:URL)=>url.pathname===checkoutPath;
 let committedBeforeReplay=false;
 await cashierPage.route(checkoutRoute,async route=>{
  if(route.request().method()!=="POST")return route.continue();
  // The first HTTP response is withheld after PostgreSQL commits.
  const first=await route.fetch({maxRedirects:0});
  expect(successfulAction(first),`Initial payment action did not redirect to success (HTTP ${first.status()})`).toBe(true);
  const receipt=await guest.request.get(guest.url());
  committedBeforeReplay=receipt.ok()&&(await receipt.text()).includes(">Lunas<");
  expect(committedBeforeReplay,"Guest receipt must show Lunas before retrying payment").toBe(true);
  const replay=await route.fetch({maxRedirects:0});
  expect(successfulAction(replay),`Payment replay did not redirect to success (HTTP ${replay.status()})`).toBe(true);
  await route.fulfill({response:replay});
 });
 await cashierPage.getByRole("button",{name:"Konfirmasi lunas"}).click();
 await expect(cashierPage.getByRole("heading",{name:"Lunas",exact:true})).toBeVisible();
 expect(committedBeforeReplay).toBe(true);
 await cashierPage.unroute(checkoutRoute);
 await expect(cashierPage.getByRole("button",{name:"Batalkan pesanan"})).toHaveCount(0);
 await guest.reload();await expect(guest.getByRole("heading",{name:"Lunas",exact:true})).toBeVisible();
 await inspectPage(guest,"receipt-paid");
 const detail=cashierPage.url().split("?")[0];
 await cashierPage.getByRole("link",{name:"Tiket dapur"}).click();await expect(cashierPage.getByRole("heading",{name:"TIKET DAPUR"})).toBeVisible();
 await expect(cashierPage.getByText("Rp20.000",{exact:false})).toHaveCount(0);
 await inspectPage(cashierPage,"kitchen");
 await ownerPage.goto("/dashboard/manage?bagian=identitas");
 const serviceRate=ownerPage.getByLabel("Biaya layanan (%)",{exact:true}),taxRate=ownerPage.getByLabel("Pajak (%)",{exact:true});
 await expect(serviceRate).toHaveValue("0");await expect(taxRate).toHaveValue("0");
 await serviceRate.fill("2,55");await taxRate.fill("10");
 await ownerPage.getByRole("button",{name:"Simpan pengaturan"}).click();await expect(ownerPage).toHaveURL(/success/);
 await ownerPage.reload();await expect(serviceRate).toHaveValue("2.55");await expect(taxRate).toHaveValue("10");
 await expect(ownerPage.getByRole("status").filter({hasText:"Perubahan disimpan."})).toBeVisible();
 await serviceRate.fill("0");await taxRate.fill("0");
 const [settingsResponse]=await Promise.all([
  ownerPage.waitForResponse(response=>response.request().method()==="POST"&&new URL(response.url()).pathname==="/dashboard/manage",{timeout:15000}),
  ownerPage.getByRole("button",{name:"Simpan pengaturan",exact:true}).click({timeout:10000}),
 ]);
 expect(successfulAction(settingsResponse),`Settings action did not redirect to success (HTTP ${settingsResponse.status()})`).toBe(true);
 await ownerPage.reload();
 await expect(serviceRate).toHaveValue("0");await expect(taxRate).toHaveValue("0");
 await test.step("Print paid receipts at 58 mm and 80 mm",async()=>{
  for(const width of [58,80]){
   await ownerPage.goto("/dashboard/manage?bagian=identitas");
  await ownerPage.getByLabel("Lebar struk").selectOption(String(width));
   await ownerPage.getByRole("button",{name:"Simpan pengaturan"}).click();
   await expect(ownerPage).toHaveURL(/success/);
   await cashierPage.goto(detail+"/print?kind=receipt");await cashierPage.emulateMedia({media:"print"});
   const receipt=cashierPage.locator(".receipt");
   await expect(receipt).toBeVisible();
   expect((await receipt.boundingBox())!.width).toBeCloseTo((width-4)*96/25.4,0);
    // Stress the actual print layout with long unbroken values and a large amount.
    await receipt.locator(".order-receipt-item").first().evaluate(el=>{el.textContent="Menu".repeat(80);});
    await receipt.locator(".order-receipt-amount").first().evaluate(el=>{el.textContent="Rp9.223.372.036.854.775.807";});
    await expect.poll(()=>receipt.evaluate(el=>Math.max(0,...[el,...el.querySelectorAll<HTMLElement>(".order-receipt-item,.order-receipt-amount,dd")].map(node=>node.scrollWidth-node.clientWidth)))).toBeLessThanOrEqual(1);
   await receipt.screenshot({path:test.info().outputPath("thermal-"+width+".png")});
  }
 });
 await cashierPage.emulateMedia({media:"screen"});
 await test.step("Check transaction history, report filters, and Excel export",async()=>{
  await ownerPage.goto("/dashboard/orders");
  await ownerPage.getByRole("link",{name:"Riwayat transaksi",exact:true}).click();
  await expect(ownerPage.getByRole("heading",{name:"Riwayat transaksi"})).toBeVisible();
  await expect(ownerPage.getByRole("heading",{name:"Menunggu pembayaran"})).toHaveCount(0);
  await ownerPage.goto("/dashboard/reports");await inspectPage(ownerPage,"reports");
  await expect(ownerPage.getByRole("navigation",{name:"Periode cepat"}).getByRole("link")).toHaveCount(4);
  const presets=ownerPage.getByRole("navigation",{name:"Periode cepat"});
  for(const label of ["Hari ini","Kemarin","7 hari terakhir","Bulan ini"]){
   const choice=presets.getByRole("link",{name:label,exact:true});
   await choice.click();
   await expect(choice).toHaveAttribute("aria-current","page");
   await expect(presets.locator('[aria-current="page"]')).toHaveCount(1);
   await ownerPage.reload();
   await expect(choice).toHaveAttribute("aria-current","page");
   await expect(presets.locator('[aria-current="page"]')).toHaveCount(1);
  }
  const todayLink=await presets.getByRole("link",{name:"Hari ini",exact:true}).getAttribute("href");
  const today=new URL(todayLink!,"http://localhost").searchParams.get("to")!;
  const monthEndDate=new Date(today+"T00:00:00Z");
  monthEndDate.setUTCMonth(monthEndDate.getUTCMonth()+1,0);
  const end=monthEndDate.toISOString().slice(0,10);
  await expect(ownerPage.getByLabel("Dari",{exact:true})).toHaveValue(today.slice(0,8)+"01");
  await expect(ownerPage.getByLabel("Sampai",{exact:true})).toHaveValue(end);
  const exportLink=await ownerPage.getByRole("link",{name:"Ekspor Excel"}).getAttribute("href");
  expect(new URL(exportLink!,"http://localhost").searchParams.get("to")).toBe(end);
  await ownerPage.setViewportSize({width:390,height:844});
  await expect(presets).toHaveCSS("display","grid");
  expect(await presets.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(2);
  await ownerPage.getByRole("button",{name:"Terapkan filter"}).click();
  await expect(ownerPage).toHaveURL(/period=custom/);
  await expect(presets.locator('[aria-current="page"]')).toHaveCount(0);
  await noHorizontalOverflow(ownerPage);
 
  await ownerPage.setViewportSize({width:1440,height:900});await noHorizontalOverflow(ownerPage);
  const paymentSummary=ownerPage.locator("section.dashboard-hero").filter({has:ownerPage.getByText("Total pembayaran",{exact:true})});
  const paymentTotal=paymentSummary.locator("strong.owner-hero-value");
  await expect(paymentTotal).toBeVisible();
  await expect(paymentTotal).toHaveText("Rp20.000");
  const download=await ownerPage.request.get(await ownerPage.getByRole("link",{name:"Ekspor Excel"}).getAttribute("href")??"");
  expect(download.ok()).toBeTruthy();expect((await download.body()).subarray(0,2).toString()).toBe("PK");
 });
 const photoPath="/api/menu-photo/"+original.order.lines[0].menuId;
 const photo=await sharp({create:{width:32,height:24,channels:3,background:"#94693f"}}).png().toBuffer();
 const uploads=await Promise.all([1,2].map(()=>ownerPage.request.put(photoPath,{headers:{origin:base,"content-type":"image/png"},data:photo})));
 for(const upload of uploads)expect(upload.status()).toBe(200);
 const image=await ownerPage.request.get(photoPath);
 expect(image.headers()["cache-control"]).toContain("no-store");
 expect((await sharp(await image.body()).metadata()).format).toBe("jpeg");
 await test.step("Measure Order queue, report and photo requests",async()=>{
  // Measure real requests at modest concurrency while the fixture photo exists.
  const timings:Record<string,number[]>={};
  for(const [label,request,url] of [
   ["queue",cashierPage.request,"/dashboard/orders"],
   ["report",ownerPage.request,"/dashboard/reports"],
   ["photo",ownerPage.request,photoPath]
  ] as const){
   timings[label]=[];
   for(let batch=0;batch<3;batch++){
    await Promise.all(Array.from({length:4},async()=>{
     const start=performance.now();
     const response=await request.get(url);
     expect(response.status()).toBe(200);
     await response.body();
     timings[label].push(Math.round(performance.now()-start));
    }));
   }
  }
  await test.info().attach("parallel-http-ms",{body:JSON.stringify(timings),contentType:"application/json"});
  console.log("parallel-http-ms",JSON.stringify(timings));
 });
 const otherUser="other-"+suffix,otherName="Kedai Pesisir "+suffix;
 const shortPlan="Paket Tujuh Hari "+suffix;
 await page.goto("/admin?bagian=paket");
 await page.getByRole("button",{name:"+ Buat paket",exact:true}).click();
 await plan.getByLabel("Nama",{exact:true}).fill(shortPlan);
 await plan.getByLabel("Durasi (hari)").fill("7");
 await plan.getByLabel("Harga jual (rupiah)").fill("15000");
 await plan.getByRole("button",{name:"Simpan paket"}).click();
 await expect(page.getByRole("status").filter({hasText:"Perubahan tersimpan."})).toBeVisible();await page.goto("/admin?bagian=aktivasi");
 await activate.locator("select[name=planId]").selectOption({label:shortPlan+" · Rp15.000"});
 await activate.getByLabel("Nama outlet").fill(otherName);
 await activate.getByLabel("Slug permanen").fill("pesisir-"+suffix);
 await activate.getByLabel("Username pemilik").fill(otherUser);
 
 await activate.getByLabel("Pembayaran langganan telah diterima").check();
 await activate.getByRole("button",{name:"Buat akun dan aktifkan"}).click();
 const otherTemp=await issuedPassword(page);await page.goto("/admin?bagian=pelanggan");await expect(page.getByText("pesisir-"+suffix+" · "+otherUser)).toBeVisible();
 const other=await browser.newContext({baseURL:base});
 const otherPage=await other.newPage();
 watch(otherPage);
 await login(otherPage,otherUser,otherTemp);
 await change(otherPage,otherTemp,password());
 await expect(otherPage.getByText(/Langganan berakhir dalam 7 hari/)).toBeVisible();
 await otherPage.goto("/dashboard/orders");
 await expect(otherPage.getByText("Belum ada pesanan menunggu pembayaran.")).toBeVisible();
 expect((await otherPage.request.get(detail)).status()).toBe(404);
 expect((await otherPage.request.post("/api/orders",{headers:{origin:base},data:edit})).status()).toBe(409);
 expect((await otherPage.request.get(photoPath)).status()).toBe(404);
 expect((await otherPage.request.delete(photoPath,{headers:{origin:base}})).ok()).toBe(false);
 expect((await ownerPage.request.get(photoPath)).status()).toBe(200);
 expect((await page.request.get(photoPath)).status()).toBe(404);
 expect((await guest.request.get(photoPath)).status()).toBe(404);
 expect((await cashierPage.request.put(photoPath,{headers:{origin:base,"content-type":"image/png"},data:photo})).status()).toBe(403);
 expect((await ownerPage.request.delete(photoPath,{headers:{origin:base}})).ok()).toBe(true);
 expect((await ownerPage.request.get(photoPath)).status()).toBe(404);
 const otherRow=page.getByRole("row").filter({hasText:otherUser});
 await otherRow.getByRole("button",{name:"Perpanjang",exact:true}).click();
 const renewal=page.getByRole("dialog",{name:"Perpanjang "+otherName});
 await renewal.getByRole("combobox",{name:"Paket perpanjangan"}).selectOption({label:"Paket E2E "+suffix});
 await renewal.getByLabel("Pembayaran diterima",{exact:true}).check();
 const renewalRoute=(url:URL)=>url.pathname==="/admin";
 let successfulRenewalResponses=0;
 await page.route(renewalRoute,async route=>{
  if(route.request().method()!=="POST")return route.continue();
  const results=await Promise.all([route.fetch({maxRedirects:0}),route.fetch({maxRedirects:0})]);
  successfulRenewalResponses=results.filter(successfulAction).length;
  await route.fulfill({response:results[0]});
 });
 await renewal.getByRole("button",{name:"Perpanjang",exact:true}).click();
 await expect(page.getByRole("status").filter({hasText:"Perubahan tersimpan."})).toBeVisible();
 await page.goto("/admin?bagian=riwayat");await expect(page.getByText(otherName+" · Paket E2E "+suffix,{exact:false})).toHaveCount(1);
 const exportUrl=await page.getByRole("link",{name:"Ekspor CSV"}).getAttribute("href");
 const exported=await page.request.get(exportUrl!);
 expect(exported.status()).toBe(200);expect(await exported.text()).toContain(otherName);
 expect((await otherPage.request.get(exportUrl!)).status()).toBe(403);
 expect(successfulRenewalResponses).toBe(2);
 await page.unroute(renewalRoute);
 await expect(page.getByText(otherName+" · "+shortPlan,{exact:false})).toHaveCount(1);
 await otherPage.goto("/dashboard");
 await expect(otherPage.getByText(/Langganan berakhir dalam/)).toHaveCount(0);
 await page.goto("/admin?bagian=pelanggan");await otherRow.getByRole("button",{name:"Detail akun"}).click();
 const account=page.getByRole("dialog",{name:"Pengaturan akun "+otherName});
 await account.getByLabel("Reset kata sandi sementara (24 jam)").check();
 await account.getByLabel("Saya mengonfirmasi perubahan akses akun.").check();
 // Two immediate submit attempts must produce a single action request and a single result.
 await page.setViewportSize({width:390,height:844});
 let resetRequests=0;
 const countReset=(request:import("@playwright/test").Request)=>{
  if(request.method()==="POST"&&request.headers()["next-action"]&&new URL(request.url()).pathname==="/admin")resetRequests++;
 };
 page.on("request",countReset);
 await account.locator("form.order-admin-account-form").evaluate((form:HTMLFormElement)=>{form.requestSubmit();form.requestSubmit();});
 const resetCredential=account.getByRole("region",{name:"Kata sandi sementara"});
 await expect(resetCredential).toHaveCount(1);
 await expect(resetCredential).toBeVisible();
 await expect(account.getByText("Perubahan tersimpan.",{exact:true})).toHaveCount(1);
 await expect(account.locator("form.order-admin-account-form")).toHaveCount(0);
 expect(resetRequests).toBe(1);
 await expect(page.locator("dialog[open]")).toHaveCount(1);
 await resetCredential.getByRole("button",{name:"Tampilkan",exact:true}).click();
 await expect(resetCredential.getByText(/^[0-9a-f]{64}$/)).toBeVisible();
 await expect(page.locator("dialog[open]")).toHaveCount(1);
 await resetCredential.getByRole("button",{name:"Sembunyikan",exact:true}).click();
 await expect(resetCredential.getByText(/^[0-9a-f]{64}$/)).toHaveCount(0);
 await expect(resetCredential).toHaveCount(1);
 await expect(account.getByText("Perubahan tersimpan.",{exact:true})).toHaveCount(1);
 expect(resetRequests).toBe(1);
 await resetCredential.getByRole("button",{name:"Tutup",exact:true}).click();
 await expect(account).not.toBeVisible();
 await expect(resetCredential).toHaveCount(0);
 await otherRow.getByRole("button",{name:"Detail akun"}).click();
 await expect(account.locator("form.order-admin-account-form")).toBeVisible();
 await expect(resetCredential).toHaveCount(0);
 await expect(account.getByText("Perubahan tersimpan.",{exact:true})).toHaveCount(0);
 expect(resetRequests).toBe(1);
 await account.getByRole("button",{name:"Tutup",exact:true}).click();
 page.off("request",countReset);
 await page.setViewportSize({width:1440,height:900});
 await expect.poll(async()=>{
  await otherPage.goto("/dashboard");
  return new URL(otherPage.url()).pathname;
 }).toBe("/login");
 let limited;
 for(let i=0;i<21;i++){
  const response=await newOrder("Batas pesanan "+i);
  if(response.status()===429){limited=response;break;}
  expect(response.status()).toBe(200);
 }
 expect(limited?.status()).toBe(429);
 expect(Number(limited?.headers()["retry-after"])).toBeGreaterThan(0);
 const independentTable=await newOrder("Pesanan meja kedua",otherTableToken);
 expect(independentTable.status()).toBe(200);
 await ownerPage.goto("/dashboard/manage?bagian=meja");
 const tableSummary=section(ownerPage,"Meja").locator("article").filter({hasText:"Meja 01"}).getByRole("button",{name:"Pengaturan meja"});
 const tableForm=ownerPage.getByRole("dialog",{name:"Pengaturan Meja 01"});
 await tableSummary.click();
 await tableForm.getByLabel("Ganti tautan (tautan lama tidak berlaku)").check();
 ownerPage.once("dialog",d=>d.accept());
 await tableForm.getByRole("button",{name:"Simpan meja"}).click();
 await expect.poll(async()=>(await guest.request.get(base+qr)).status()).toBe(404);
 expect((await post(original)).ok()).toBe(false);
 await ownerPage.reload();
 await tableSummary.click();
 const rotatedToken=(await tableForm.locator('input[aria-label="Tautan meja"]').inputValue({timeout:5000})).split("/").at(-1);
 expect(rotatedToken).toMatch(/^[0-9a-f]{64}$/);
 expect((await newOrder("Percobaan setelah rotasi",rotatedToken)).status()).toBe(429);
 expect(browserErrors).toEqual([]);
 await other.close();
 await ownerContext.close();await guestContext.close();await cashierContext.close();
});

test("public landing and login fit mobile and desktop",async({page})=>{
 for(const viewport of viewports){
  await page.setViewportSize(viewport);await page.goto("/");
  await expect(page.getByRole("heading",{level:1})).toContainText("Pesan dari meja");
  await noHorizontalOverflow(page);
  await page.getByRole("navigation",{name:"Navigasi utama"}).getByRole("link",{name:"Paket",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Paket langganan"})).toBeInViewport();
  await page.goto("/login");await expect(page.getByRole("button",{name:"Masuk",exact:true})).toBeVisible();await noHorizontalOverflow(page);
 }
});

for(const width of [390,1440])test('canonical store navigation '+width,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto('/');
 await expect(page.locator('.hero a[href^="https://wa.me/"]')).toHaveCount(0);
 const footer=page.locator('main footer.mumix-ecosystem-footer');
 await expect(footer).toHaveCount(1);
 await expect(footer.getByRole('link',{name:/Jelajahi ekosistem MUMIX/})).toHaveAttribute('href','https://www.mumix.biz.id/');
 await expect(page.locator('main footer')).toHaveCount(1);
 await expect(page.locator('body > .mumix-work-footer')).not.toBeVisible();
 await expect(page.getByRole('heading',{name:'Pertanyaan umum',exact:true})).toBeVisible();
 const nav=page.getByRole('navigation',{name:'Navigasi utama'});
 await expect(nav).toBeVisible();
 await expect(nav.getByRole('link')).toHaveCount(3);
 await expect(page.locator('a[href="#paket"],a[href="/#paket"]')).toHaveCount(1);
 await expect(nav.getByRole('link',{name:'Beranda',exact:true})).toHaveAttribute('aria-current','page');
 await nav.getByRole('link',{name:'Paket',exact:true}).click();
 await expect(nav.getByRole('link',{name:'Paket',exact:true})).toHaveAttribute('aria-current','location');
 const bounds=await nav.boundingBox();
 if(width===390){
  expect(bounds?.x).toBeGreaterThan(0);
  expect((bounds?.x??0)+(bounds?.width??0)).toBeLessThan(width);
  expect((bounds?.y??0)+(bounds?.height??0)).toBeLessThan(844);
  expect(await nav.evaluate(n=>getComputedStyle(n).position)).toBe('fixed');
  await expect(nav.locator('svg').first()).toBeVisible();
 }
 await expect(nav.getByRole('link',{name:'Masuk',exact:true})).toBeVisible();
});

for(const width of [390,1440])test('consistent login card '+width,async({page})=>{
 await page.setViewportSize({width,height:844});await page.goto('/login');
 const card=page.locator('.mumix-auth-card');await expect(card).toBeVisible();
 await expect(card.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();
 await expect(card.locator('.mumix-auth-icon svg')).toBeVisible();
 await expect(card.getByRole('button',{name:'Masuk',exact:true})).toBeVisible();
 await expect(page.getByText(/Powered by/i)).not.toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 const bounds=await card.boundingBox();expect(bounds?.width??0).toBeLessThanOrEqual(431);
});
