import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import type { UploadDatabase, UploadSchema } from './upload-database.ts';
import { MAX_TRACKED_MATCHES_PER_PLAYER, TRACKED_MATCH_TRIM_BATCH } from './tracked-match-retention.ts';

export function uploadStore(client: SupabaseClient<UploadSchema>): UploadDatabase {
  return {
    rpc: (name, args) => client.rpc(name, args),
    writePlayer: row => client.from('players').upsert(row, { onConflict: 'provider,provider_player_uid' }).select('id').single(),
    writeMatch: row => client.from('tracked_matches').upsert(row, { onConflict: 'player_id,match_uid' }).select('id').single(),
    readSurplus: playerId => client.from('tracked_matches').select('id').eq('player_id', playerId)
      .order('played_at', { ascending: false }).order('id', { ascending: false })
      .range(MAX_TRACKED_MATCHES_PER_PLAYER, MAX_TRACKED_MATCHES_PER_PLAYER + TRACKED_MATCH_TRIM_BATCH - 1),
    deleteSurplus: (playerId, ids) => client.from('tracked_matches').delete().eq('player_id', playerId).in('id', ids),
    recorders: {
      from: table => ({ upsert: (row, options) => client.from(table).upsert(row, options) }),
    },
  };
}
