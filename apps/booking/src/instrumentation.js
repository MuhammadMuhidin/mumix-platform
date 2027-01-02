export async function register(){
 if(process.env.NEXT_RUNTIME==='nodejs'&&process.env.NODE_ENV==='production'&&process.env.CONTROL_DATABASE_URL){
  const {startReconciliation}=await import('./server/reconcile.mjs');
  startReconciliation();
  const {passwordRecovery,notificationWorker}=await import('./server/recovery.mjs');
  passwordRecovery.startWorker();
    notificationWorker.startWorker();
    const {signup}=await import('./server/signup.mjs');
    signup.startWorker();
 }
}
