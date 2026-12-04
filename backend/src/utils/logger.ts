import pino, { type DestinationStream } from 'pino';

export function createLogger(destination?: DestinationStream) {
  const sensitive = [
    'authKey',
    'currentAuthKey',
    'newAuthKey',
    'ciphertext',
    'wrappedVaultKey',
    'newWrappedVaultKey',
    'password',
  ];
  return pino(
    {
      redact: {
        paths: [
          ...sensitive,
          ...sensitive.map((field) => `req.body.${field}`),
          ...sensitive.map((field) => `body.${field}`),
          'req.headers.cookie',
          'req.headers.authorization',
          'headers.cookie',
          'headers.authorization',
        ],
        remove: true,
      },
    },
    destination,
  );
}
