import {z} from "zod";
import {NextResponse} from "next/server";
import {mutation} from "@/shared/http";
import {db} from "@/shared/db";
import {denied} from "@/shared/errors";
import {passwordIdentity} from "@/modules/auth/guards";
import {configureTotp,TOTP_CHALLENGE} from "@/modules/auth/admin-totp";
import {SESSION,cookieOptions} from "@/modules/auth/secrets";
import {clientAddress,limit} from "@/shared/rate-limit";
export const POST=mutation(z.strictObject({operation:z.enum(["begin","enable","disable"]),password:z.string().min(1).max(128),code:z.string().max(32).optional(),enrollmentId:z.string().max(64).optional()}),async({req,token,requestId},input)=>{
 const actor=await db("control").$transaction(tx=>passwordIdentity(tx,token));
 if(actor.role!=="ADMIN"||actor.tenant_id!==null||actor.must_change_password)throw denied();
 await limit("control","totp-config-account",actor.user_id,10,900);
 await limit("control","totp-config-ip",clientAddress(req.headers),50,900);
 const result=await configureTotp(token,input.password,input.operation,input.code??"",input.enrollmentId??"",requestId);
 const res=NextResponse.json(result);
 if(input.operation!=="begin"){res.cookies.set(SESSION,"",{...cookieOptions,maxAge:0});res.cookies.set(TOTP_CHALLENGE,"",{...cookieOptions,maxAge:0});}
 return res;
});
