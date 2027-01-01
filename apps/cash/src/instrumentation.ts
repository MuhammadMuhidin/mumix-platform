export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recovery, notificationWorker } = await import('./modules/auth/customer-recovery');
  const { signup } = await import('./modules/auth/signup');
  recovery.startWorker();
  notificationWorker.startWorker();
  signup.startWorker();
}
