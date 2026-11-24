// Log only known Redis error categories, never raw commands or credentials.
export function redisErrorCode(error: Error) {
  const code = /^(NOAUTH|WRONGPASS|NOPERM|ERR|OOM|READONLY|LOADING|BUSY|MISCONF|CROSSSLOT)\b/.exec(error.message)?.[1];
  if (code === 'ERR' && /AUTH.*without any password configured/i.test(error.message)) return 'AUTH_NOT_CONFIGURED';
  return code ?? 'UNKNOWN';
}
