import {test,expect,type Page} from "@playwright/test";
import {randomBytes} from "node:crypto";
const password=()=>randomBytes(24).toString("hex");
async function login(page:Page,user:string,pass:string){
 await page.goto("/login");
 await page.getByLabel("Username",{exact:true}).fill(user);
 await page.getByLabel("Kata sandi",{exact:true}).fill(pass);
 await page.getByRole("button",{name:"Masuk",exact:true}).click();
}
async function change(page:Page,old:string,next:string){
 await expect(page).toHaveURL(/\/change-password/);
 await page.getByLabel("Kata sandi saat ini").fill(old);
 await page.getByLabel("Kata sandi baru",{exact:true}).fill(next);
 await page.getByLabel("Ulangi kata sandi").fill(next);
 await page.getByRole("button",{name:"Simpan kata sandi"}).click();
 await expect(page).toHaveURL(/\/dashboard/);
}
async function noHorizontalOverflow(page:Page){await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);}
function section(page:Page,title:string){return page.locator("section").filter({has:page.getByRole("heading",{name:title,exact:true})});}
test("admin activation, owner catalog, guest order, cashier conflict and paid receipt",async({browser,page})=>{
 const admin=process.env.E2E_ADMIN_USERNAME,secret=process.env.E2E_ADMIN_PASSWORD;
 if(!admin||!secret)throw Error("Run tests/e2e/run.sh on a disposable stack.");
 const suffix=randomBytes(5).toString("hex"),slug="e2e-"+suffix,owner="owner-"+suffix,cashier="cashier-"+suffix;
 const ownerTemp=password(),ownerPass=password(),cashTemp=password(),cashPass=password();
 await login(page,admin,secret);await expect(page).toHaveURL(/\/admin/);await noHorizontalOverflow(page);
 await expect(page.getByRole("navigation",{name:"Menu utama"}).getByText("Pelanggan & paket")).toBeVisible();
 const plan=section(page,"Buat paket");
 await plan.getByLabel("Nama",{exact:true}).fill("Paket E2E");
 await plan.getByLabel("Durasi (hari)").fill("30");await plan.getByLabel("Harga (rupiah)").fill("50000");
 await plan.getByRole("button",{name:"Simpan paket"}).click();
 const activate=section(page,"Aktifkan outlet");
 await expect(activate.getByLabel("Nama outlet")).toBeVisible();
 await activate.getByLabel("Nama outlet").fill("Outlet E2E");
 await activate.getByLabel("Slug permanen").fill(slug);
 await activate.getByLabel("Username pemilik").fill(owner);
 await activate.getByLabel("Kata sandi sementara").fill(ownerTemp);
 await activate.getByLabel("Pembayaran langganan telah diterima").check();
 await activate.getByRole("button",{name:"Buat akun dan aktifkan"}).click();
 await expect(page.getByText(slug+" · "+owner)).toBeVisible();
 const ownerContext=await browser.newContext({baseURL:"http://localhost:3140",viewport:{width:390,height:844}}),ownerPage=await ownerContext.newPage();
 await login(ownerPage,owner,ownerTemp);await change(ownerPage,ownerTemp,ownerPass);
 await ownerPage.goto("/dashboard/manage");await noHorizontalOverflow(ownerPage);
 await expect(ownerPage.getByRole("navigation",{name:"Menu utama"}).getByText("Laporan")).toBeVisible();
 const category=section(ownerPage,"Kategori");
 await category.getByLabel("Nama kategori").fill("Makanan");await category.getByRole("button",{name:"Tambah kategori"}).click();
 await expect(category.locator("summary").filter({hasText:"Makanan"})).toBeVisible();
 const menu=section(ownerPage,"Menu");
 await menu.getByLabel("Nama menu").fill("Nasi Goreng");await menu.getByLabel("Harga (Rp)",{exact:true}).first().fill("20000");await menu.getByRole("button",{name:"Tambah menu"}).click();
 await expect(menu.getByText(/Nasi Goreng · Rp20.000/)).toBeVisible();
 const tables=section(ownerPage,"Meja");
 await tables.getByLabel("Nama meja",{exact:true}).fill("Meja 01");await tables.getByRole("button",{name:"Tambah meja"}).click();
 await tables.locator("summary").filter({hasText:"Meja 01"}).click();
 const qr=await tables.getByRole("link",{name:"Buka tautan pemesanan"}).getAttribute("href");
 expect(qr).toMatch(new RegExp("/"+slug+"/t/[0-9a-f]{64}"));
 await tables.getByRole("link",{name:"Cetak QR"}).click();
 await expect(ownerPage.getByRole("img",{name:"QR pemesanan meja"})).toBeVisible();
 await ownerPage.goto("/dashboard/manage");
 const hours=section(ownerPage,"Jadwal mingguan");
 // Today's local weekday can differ from runner time. Configure all days.
 for(const day of ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"]){
  const form=hours.locator("form").filter({has:ownerPage.getByRole("button",{name:"Simpan "+day,exact:true})});
  await form.getByLabel("Tutup",{exact:true}).uncheck();await form.getByLabel("24 jam").check();await form.getByRole("button",{name:"Simpan "+day,exact:true}).click();
  await expect(form.getByLabel("24 jam")).toBeChecked();
 }
 const cash=section(ownerPage,"Akun kasir");
 await cash.getByLabel("Username",{exact:true}).fill(cashier);await cash.getByLabel("Kata sandi sementara (minimal 15 karakter)").fill(cashTemp);await cash.getByRole("button",{name:"Buat kasir"}).click();
 await expect(cash.getByText(cashier,{exact:true})).toBeVisible();
 const guestContext=await browser.newContext({baseURL:"http://localhost:3140",viewport:{width:390,height:844}}),guest=await guestContext.newPage();
 const base="http://localhost:3140";
 const noQr=await guest.goto(base+"/"+slug);expect(noQr?.status()).toBe(404);
 await guest.goto(base+qr);await expect(guest.getByRole("heading",{name:"Outlet E2E"})).toBeVisible();await noHorizontalOverflow(guest);
 await guest.getByRole("group",{name:"Kategori menu"}).getByRole("button",{name:"Makanan"}).click();
 await expect(guest.getByRole("heading",{name:"Nasi Goreng"})).toBeVisible();
 await guest.getByRole("button",{name:"Tambah",exact:true}).click();await expect(guest.getByRole("heading",{name:"Total Rp20.000"})).toBeVisible();
 await expect(guest.getByRole("link",{name:/Lihat keranjang/})).toBeVisible();
 await guest.getByRole("button",{name:"Tambah jumlah Nasi Goreng"}).click();await expect(guest.getByRole("heading",{name:"Total Rp40.000"})).toBeVisible();
 await guest.getByRole("button",{name:"Kurangi Nasi Goreng"}).click();await expect(guest.getByRole("heading",{name:"Total Rp20.000"})).toBeVisible();
 await guest.reload();await expect(guest.getByRole("heading",{name:"Keranjang (1)"})).toBeVisible();
 await guest.getByLabel("Nama panggilan (opsional)").fill("Tamu E2E");
 await guest.getByRole("button",{name:"Buat pesanan"}).click();await expect(guest).toHaveURL(/\/receipt\/[0-9a-f]{64}/);
 await expect(guest.getByRole("heading",{name:"Menunggu pembayaran"})).toBeVisible();
 const cashierContext=await browser.newContext({baseURL:"http://localhost:3140",viewport:{width:390,height:844}}),cashierPage=await cashierContext.newPage();
 await login(cashierPage,cashier,cashTemp);await change(cashierPage,cashTemp,cashPass);
 await cashierPage.goto("/dashboard/orders");await noHorizontalOverflow(cashierPage);
 await expect(cashierPage.getByRole("navigation",{name:"Menu utama"}).getByText("Laporan")).toHaveCount(0);await cashierPage.getByRole("link").filter({hasText:"Tamu E2E"}).click();
 await cashierPage.getByRole("button",{name:"Proses pembayaran"}).click();
 await expect(cashierPage.getByRole("button",{name:"Mulai penerimaan uang"})).toBeVisible();
 await ownerPage.goto(cashierPage.url().split("?")[0]);await expect(ownerPage.getByText("Pesanan sedang diproses kasir lain.")).toBeVisible();
 await cashierPage.getByLabel("Rincian telah disetujui pengunjung dan seluruh menu tersedia.").check();
 await cashierPage.getByRole("button",{name:"Mulai penerimaan uang"}).click();
 await cashierPage.getByLabel("Uang diterima (Rp)").fill("50000");
 await expect(cashierPage.getByText("Kembalian Rp30.000")).toBeVisible();
 await cashierPage.getByLabel("Dana telah diterima dan transaksi tidak dapat dibatalkan.").check();
 await cashierPage.getByRole("button",{name:"Konfirmasi lunas"}).click();
 await expect(cashierPage.getByRole("heading",{name:"Lunas",exact:true})).toBeVisible();
 await expect(cashierPage.getByRole("button",{name:"Batalkan pesanan"})).toHaveCount(0);
 await guest.reload();await expect(guest.getByRole("heading",{name:"Lunas",exact:true})).toBeVisible();
 await cashierPage.getByRole("link",{name:"Tiket dapur"}).click();await expect(cashierPage.getByRole("heading",{name:"TIKET DAPUR"})).toBeVisible();
 await expect(cashierPage.getByText("Rp20.000",{exact:false})).toHaveCount(0);
 await ownerPage.goto("/dashboard/reports");await noHorizontalOverflow(ownerPage);
 await ownerPage.setViewportSize({width:1440,height:900});await noHorizontalOverflow(ownerPage);await expect(ownerPage.getByRole("heading",{name:"Rp20.000",exact:true}).first()).toBeVisible();
 const download=await ownerPage.request.get(await ownerPage.getByRole("link",{name:"Ekspor Excel"}).getAttribute("href")??"");
 expect(download.ok()).toBeTruthy();expect((await download.body()).subarray(0,2).toString()).toBe("PK");
 await ownerContext.close();await guestContext.close();await cashierContext.close();
});

test("public landing and login fit mobile and desktop",async({page})=>{
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  await page.setViewportSize(viewport);await page.goto("/");
  await expect(page.getByRole("heading",{level:1})).toContainText("Pesan dari meja");
  await noHorizontalOverflow(page);
  await page.getByRole("link",{name:"Lihat paket"}).click();
  await expect(page.getByRole("heading",{name:"Paket langganan"})).toBeInViewport();
  await page.goto("/login");await expect(page.getByRole("button",{name:"Masuk",exact:true})).toBeVisible();await noHorizontalOverflow(page);
 }
});
