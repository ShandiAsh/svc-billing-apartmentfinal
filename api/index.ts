import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'http';
import { buildApp } from '../server/app.ts';

// Cached across invocations on the same warm serverless instance, so the
// ledger only needs to be fetched from Supabase once per cold start.
let appPromise: ReturnType<typeof buildApp> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!appPromise) {
    appPromise = buildApp();
  }
  const app = await appPromise;
  app(req, res);
}
