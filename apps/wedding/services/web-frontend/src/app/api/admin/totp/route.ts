import {z} from 'zod';
import {readSession} from '@/lib/session';
import {call,BackendError} from '@/lib/backend';
import {trustedClientIp} from '@/lib/trusted-client-ip';
const schema=z.strictObject({operation:z.enum(['status','begin','enable','disable']),password:z.string().max(128).default(''),code:z.string().max(32).default(''),enrollmentId:z.string().max(43).default('')});
const response=z.strictObject({enabled:z.boolean(),enrollmentId:z.string().optional(),secret:z.string().optional(),uri:z.string().optional(),recoveryCodes:z.array(z.string()).optional()});
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request){
 const origin=request.headers.get('origin'),host=request.headers.get('host');
 if(!origin||!host||!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('sec-fetch-site')!=='same-origin')return Response.json({error:'Permintaan ditolak.'},{status:403,headers});
 try{if(new URL(origin).host!==host)return Response.json({error:'Permintaan ditolak.'},{status:403,headers});}catch{return Response.json({error:'Permintaan ditolak.'},{status:403,headers});}
 const session=await readSession();if(session?.user.role!=='ADMIN'||session.user.mustChangePassword)return Response.json({error:'Akses ditolak.'},{status:403,headers});
 const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return Response.json({error:'Data tidak valid.'},{status:400,headers});
 try{const data=await call('auth','/auth/admin-totp',response,{method:'POST',body:parsed.data,token:session.token,clientIp:await trustedClientIp()});return Response.json(data,{headers});}
 catch(error){const status=error instanceof BackendError?error.status:503;return Response.json({error:status===503?'Verifikasi dua langkah belum siap. Hubungi operator.':'Verifikasi gagal. Periksa kode, kata sandi, atau sesi.'},{status,headers});}
}
