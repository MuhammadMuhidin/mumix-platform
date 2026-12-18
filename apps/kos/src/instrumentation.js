export async function register(){
 if(process.env.NEXT_RUNTIME==='nodejs'&&process.env.NODE_ENV==='production'&&process.env.CONTROL_DATABASE_URL){
  const {passwordRecovery,notificationWorker}=await import('./server/recovery.mjs');
  passwordRecovery.startWorker();notificationWorker.startWorker();
  const {startRentWorker}=await import('./server/rent-worker.mjs');startRentWorker();
 }
}
