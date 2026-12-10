export async function register(){
 if(process.env.NEXT_RUNTIME==='nodejs'&&process.env.NODE_ENV==='production'&&process.env.DATABASE_URL){
  const {startReconciliation}=await import('./server/reconcile.mjs');
  startReconciliation();
  const {passwordRecovery}=await import('./server/recovery.mjs');
  passwordRecovery.startWorker();
 }
}
