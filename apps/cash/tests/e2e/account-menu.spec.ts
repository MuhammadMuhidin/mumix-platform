import {test,expect} from "@playwright/test";
import {openCustomer} from "./customer";

test("account subscription closes the popover on mobile and desktop",async({page,request})=>{
  await openCustomer(request,page.request);
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:844});
    await page.goto("/dashboard");
    await page.getByLabel("Buka menu akun").click();
    const menu=page.locator(".mumix-dashboard-account");
    const subscription=menu.getByRole("link",{name:"Langganan",exact:true});
    if(width===1440)await subscription.press("Enter");else await subscription.click();
    await expect(menu).toHaveJSProperty("open",false);
    await expect(page).toHaveURL(/\/dashboard\/settings$/);
    await expect(page.getByRole("heading",{name:"Langganan saya",exact:true})).toBeVisible();
  }
});
