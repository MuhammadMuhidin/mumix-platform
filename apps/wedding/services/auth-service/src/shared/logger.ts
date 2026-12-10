import pino, { type DestinationStream } from 'pino';

export function createLogger(destination?: DestinationStream) {
  return pino({
    redact: [
      'password', 'current', 'confirmation', 'passwordHash', 'cookie', 'authorization', 'sessionToken',
      '*.password', '*.current', '*.confirmation', '*.passwordHash', '*.cookie', '*.authorization', '*.sessionToken',
      'req.url', 'req.headers.cookie', 'req.headers.authorization', "res.headers['set-cookie']",
      'request.body.password', 'request.body.current', 'request.body.confirmation', 'req.body.password', 'req.body.current', 'req.body.confirmation', 'response.data.sessionToken',
      'token', '*.token', 'request.body.token', 'req.body.token',
    ],
  }, destination);
}
