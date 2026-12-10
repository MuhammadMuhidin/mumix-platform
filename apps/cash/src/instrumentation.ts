export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recovery } = await import('./modules/auth/customer-recovery');
  recovery.startWorker();
}
