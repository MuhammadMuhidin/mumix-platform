import pino, { type DestinationStream } from 'pino';

export function createLogger(destination?: DestinationStream) {
  return pino({
    redact: [
      'password', 'passwordHash', 'cookie', 'authorization', 'sessionToken',
      '*.password', '*.passwordHash', '*.cookie', '*.authorization', '*.sessionToken',
      'req.url', 'req.headers.cookie', 'req.headers.authorization', "res.headers['set-cookie']",
      'request.body.password', 'response.data.sessionToken',
    ],
  }, destination);
}
