export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recovery, notificationWorker } = await import('./modules/auth/customer-recovery');
  recovery.startWorker();
    notificationWorker.startWorker();
}
