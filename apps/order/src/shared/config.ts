import { z } from "zod";
const schema=z.object({
 APP_ORIGIN:z.url().refine(v=>{const u=new URL(v);return u.origin===v&&(u.protocol==="https:"||["localhost","127.0.0.1"].includes(u.hostname));}),
 CONTROL_DATABASE_URL:z.string().startsWith("postgresql://"),
 TENANT_DATABASE_URL:z.string().startsWith("postgresql://"),
 STORAGE_ENDPOINT:z.url(),
 STORAGE_BUCKET:z.string().regex(/^[a-z0-9-]{3,63}$/),
 STORAGE_ACCESS_KEY:z.string().min(16),
 STORAGE_SECRET_KEY:z.string().min(32),
 ORDER_TOTP_KEY:z.preprocess(v=>v===""?undefined:v,z.string().regex(/^[0-9a-f]{64}$/).optional()),
 TRUST_PROXY_IP:z.enum(["yes","no"]).default("no"),
 WHATSAPP_NUMBER:z.preprocess(v=>v===""?undefined:v,z.string().regex(/^\d{8,15}$/).optional()),
});
let cached:z.infer<typeof schema>|undefined;
export function config(){return cached??=schema.parse(process.env);}
