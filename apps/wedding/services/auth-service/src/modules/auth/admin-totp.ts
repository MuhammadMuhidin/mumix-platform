import {createHash,randomBytes} from 'node:crypto';
import {verify} from 'argon2';
import type {PrismaClient,Prisma} from '@/generated/prisma/client';
import {ApiError} from '@/shared/http';
import {newSecret,sealSecret,openSecret,encodeBase32,compactEnrollmentUri,matchingCounter,newRecoveryCodes,recoveryDigest} from './totp-crypto';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const invalid=()=>new ApiError(401,'TOTP_INVALID','Verification failed or expired');
const pending={totpPendingSecret:null,totpPendingHash:null,totpPendingSessionHash:null,totpPendingExpires:null};
const challenge={totpChallengeHash:null,totpChallengeVersion:null,totpChallengeExpires:null,totpChallengeAttempts:0};
type Tx=Prisma.TransactionClient;
async function locked(tx:Tx,id:string){
 await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR UPDATE`;
 const account=await tx.user.findUnique({where:{id}});
 if(!account||account.role!=='ADMIN'||account.deletedAt||account.mustChangePassword)return null;
 return account;
}
export function createAdminTotp(prisma:PrismaClient,master:string|undefined){
 function key(){if(!master||!/^[0-9a-fA-F]{64}$/.test(master))throw new ApiError(503,'TOTP_UNAVAILABLE','TOTP key unavailable');return master;}
 return {
 async start(id:string,version:number){
  return prisma.$transaction(async tx=>{
   const a=await locked(tx,id);if(!a||a.version!==version)throw invalid();
   if(!a.totpSecret)return null;
   key();
   const challengeToken=token();
   await tx.user.update({where:{id},data:{totpChallengeHash:digest(challengeToken),totpChallengeVersion:version,totpChallengeExpires:new Date(Date.now()+300000),totpChallengeAttempts:0}});
   return {challengeToken,expiresIn:300};
  });
 },
 async cancel(raw:string){await prisma.user.updateMany({where:{totpChallengeHash:digest(raw)},data:challenge});},
 async verifyChallenge(raw:string,code:string){
  const result=await prisma.$transaction(async tx=>{
   const hash=digest(raw);
   const candidate=await tx.user.findUnique({where:{totpChallengeHash:hash},select:{id:true}});
   if(!candidate)return null;
   const a=await locked(tx,candidate.id);
   if(!a||!a.totpSecret||a.totpChallengeHash!==hash||a.totpChallengeVersion!==a.version||!a.totpChallengeExpires||a.totpChallengeExpires<=new Date()||a.totpChallengeAttempts>=5)return null;
   const counter=matchingCounter(openSecret(a.totpSecret,key(),'wedding',a.id),code,Date.now(),Number(a.totpLastCounter));
   const recovery=recoveryDigest(code,key(),'wedding',a.id);
   const recovered=recovery!==null&&a.totpRecoveryHashes.includes(recovery);
   if(counter===null&&!recovered){
    await tx.user.update({where:{id:a.id},data:{totpChallengeAttempts:{increment:1}}});return null;
   }
   await tx.user.update({where:{id:a.id},data:{...challenge,...(counter!==null?{totpLastCounter:BigInt(counter)}:{}),...(recovered?{totpRecoveryHashes:a.totpRecoveryHashes.filter(h=>h!==recovery)}:{})}});
   return {id:a.id,email:a.email,role:a.role,version:a.version};
  });
  if(!result)throw invalid();return result;
 },
 async configure(id:string,version:number,sessionToken:string,operation:'status'|'begin'|'enable'|'disable',password:string,code:string,enrollment:string){
  const current=await prisma.user.findUnique({where:{id},select:{passwordHash:true}});
  if(operation!=='status'&&(!current||!await verify(current.passwordHash,password)))throw invalid();
  return prisma.$transaction(async tx=>{
   const a=await locked(tx,id);if(!a||a.version!==version)throw invalid();
   if(operation==='status')return {enabled:!!a.totpSecret};
   if(!current||a.passwordHash!==current.passwordHash)throw invalid();
   const k=key();
   if(operation==='begin'){
    if(a.totpSecret)throw new ApiError(409,'TOTP_CONFLICT','Already enabled');
    const secret=newSecret(), enrollmentId=token();
    await tx.user.update({where:{id},data:{totpPendingSecret:sealSecret(secret,k,'wedding',id),totpPendingHash:digest(enrollmentId),totpPendingSessionHash:digest(sessionToken),totpPendingExpires:new Date(Date.now()+300000)}});
    return {enabled:false,enrollmentId,secret:encodeBase32(secret),uri:compactEnrollmentUri(secret,'Mumix Wedding',id)};
   }
   if(operation==='enable'){
    if(a.totpSecret||!a.totpPendingSecret||a.totpPendingHash!==digest(enrollment)||a.totpPendingSessionHash!==digest(sessionToken)||!a.totpPendingExpires||a.totpPendingExpires<=new Date())throw invalid();
    const counter=matchingCounter(openSecret(a.totpPendingSecret,k,'wedding',id),code);
    if(counter===null)throw invalid();
    const recoveryCodes=newRecoveryCodes();
    const recoveryHashes=recoveryCodes.map(code=>{
     const hash=recoveryDigest(code,k,'wedding',id);
     if(hash===null)throw new Error('Invalid generated recovery code');
     return hash;
    });
    await tx.user.update({where:{id},data:{...pending,...challenge,totpSecret:a.totpPendingSecret,totpLastCounter:BigInt(counter),totpRecoveryHashes:recoveryHashes,version:{increment:1}}});
    return {enabled:true,recoveryCodes};
   }
   if(!a.totpSecret)throw invalid();
   const counter=matchingCounter(openSecret(a.totpSecret,k,'wedding',id),code,Date.now(),Number(a.totpLastCounter));
   const recovery=recoveryDigest(code,k,'wedding',id);
   if(counter===null&&(!recovery||!a.totpRecoveryHashes.includes(recovery)))throw invalid();
   await tx.user.update({where:{id},data:{...pending,...challenge,totpSecret:null,totpLastCounter:BigInt(-1),totpRecoveryHashes:[],version:{increment:1}}});
   return {enabled:false};
  });
 }
 };
}
