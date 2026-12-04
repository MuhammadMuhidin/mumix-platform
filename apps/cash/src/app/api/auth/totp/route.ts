import {z} from "zod";
import {mutation} from "@/shared/http";
import {clientAddress,limit} from "@/shared/rate-limit";
import {verifyLoginChallenge,TOTP_CHALLENGE} from "@/modules/auth/admin-totp";
import {sessionResponse} from "@/modules/auth/response";
import {cookieOptions} from "@/modules/auth/secrets";
export const POST=mutation(z.strictObject({code:z.string().min(1).max(32)}),async({req,requestId},input)=>{
 await limit("control","totp-login-ip",clientAddress(req.headers),50,300);
 const full=await verifyLoginChallenge(req.cookies.get(TOTP_CHALLENGE)?.value,input.code,requestId);
 const res=sessionResponse("ADMIN",full);res.cookies.set(TOTP_CHALLENGE,"",{...cookieOptions,maxAge:0});return res;
});
