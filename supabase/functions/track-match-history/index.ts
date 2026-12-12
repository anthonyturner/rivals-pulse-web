import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { trackMatchHandler } from './upload-handler.ts';
import { createUploadTiming } from './upload-timing.ts';
import type { UploadSchema } from './upload-database.ts';
import { uploadStore } from './upload-store.ts';

const startTiming = createUploadTiming({
  env: name => Deno.env.get(name), now: () => performance.now(), wallNow: () => Date.now(),
  random: () => Math.random(), emit: line => console.info(line),
});

Deno.serve(trackMatchHandler({
  env: name => Deno.env.get(name), wallNow: () => Date.now(), startTiming,
  createDatabase: (url, key) => {
    const client = createClient<UploadSchema>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return uploadStore(client);
  },
}));
