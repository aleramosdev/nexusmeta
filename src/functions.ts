import { onRequest } from 'firebase-functions/v2/https';
import { createServer } from './server.js';

const app = createServer();

// Cloud Function 2nd Gen rodando diretamente na região de São Paulo (southamerica-east1)
export const api = onRequest(
  {
    region: 'southamerica-east1',
    memory: '1GiB',
    timeoutSeconds: 300,
    cors: true,
  },
  app
);
