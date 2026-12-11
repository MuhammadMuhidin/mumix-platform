"use server";
import {redirect} from "next/navigation";
import {checkOrigin,sessionToken} from "@/shared/page-auth";
import {paymentAction} from "@/modules/payment/service";
export async function checkoutAction(form:FormData){
 const id=String(form.get("orderId")??"");
 if(!/^[a-f0-9-]{36}$/i.test(id))redirect("/dashboard/orders");
 let result="success";
 try{
  await checkOrigin();
  await paymentAction(await sessionToken("customer"),{...Object.fromEntries(form),confirmed:form.get("confirmed")==="on"});
 }catch{result="error";}
 // Canceled orders are no longer in the cashier\u0027s accessible detail scope.
 if(form.get("action")==="cancel")redirect("/dashboard/orders?cancel="+result);
 redirect("/dashboard/orders/"+id+"?"+result+"=1");
}
