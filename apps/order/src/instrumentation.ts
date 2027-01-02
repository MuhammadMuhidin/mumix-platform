export async function register(){
  if(process.env.NEXT_RUNTIME==="nodejs"&&process.env.NODE_ENV==="production"){
    const {passwordRecovery,notificationWorker}=await import("./modules/auth/recovery");
    const {signup}=await import("./modules/auth/signup");
    passwordRecovery.startWorker();
    notificationWorker.startWorker();
    signup.startWorker();
  }
}
