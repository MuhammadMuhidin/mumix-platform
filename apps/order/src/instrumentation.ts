export async function register(){
  if(process.env.NEXT_RUNTIME==="nodejs"&&process.env.NODE_ENV==="production"){
    const {passwordRecovery}=await import("./modules/auth/recovery");
    passwordRecovery.startWorker();
  }
}
