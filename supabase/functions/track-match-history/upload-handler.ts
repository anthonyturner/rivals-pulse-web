import type { UploadDatabase } from './upload-database.ts';
import type { UploadTiming } from './upload-timing.ts';
import { IdentityError, recorderId, verifyOverwolfSession } from '../_shared/overwolf-identity.ts';
import { readExtendedUpload, type ExtendedUpload } from './extended-payload.ts';
import {
  asRecord,
  parseParticipants,
  PayloadError,
  readHalfSeason,
  readMatchContext,
  readMatchUid,
  readPlayedAt,
  rosterFingerprint,
  storableMatch,
} from './match-payload.ts';
import { recordTrackedMatchRecorder } from './tracked-match-recorder.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-overwolf-session',
  // Without this the app cannot read Retry-After from a 429 (a browser hides response headers from other origins).
  'Access-Control-Expose-Headers': 'Retry-After',
};

const PROVIDER = 'gep';

/**
 * Uploads one user may make per hour. Matches last ten minutes or more, so a player sends a handful
 * an hour; 30 leaves room for a long session and for retries without letting a script flood the table.
 */
const UPLOAD_LIMIT = 30;
const UPLOAD_WINDOW = '1 hour';

export interface UploadRuntime {
  env(name: string): string | undefined;
  createDatabase(url: string, serviceKey: string): UploadDatabase;
  startTiming(): UploadTiming;
  wallNow(): number;
  verifySession?: typeof verifyOverwolfSession;
  recorder?: typeof recorderId;
}

/**
 * Records a match from the app. The caller must hold an Overwolf session token that Overwolf confirms;
 * `playerName` in the body is still the client's claim (issue 388 binds it).
 */
export function trackMatchHandler(runtime: UploadRuntime): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') {
      return new Response('ok', { headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return json({ error: 'Method not allowed' }, 405);
    }

    const timing = runtime.startTiming();
    let status = 500;
    let partial = false;
    const respond = (value: unknown, code = 200, headers: Record<string, string> = {}): Response => {
      status = code;
      return json(value, code, headers);
    };
    try {
      timing.begin('verification');
      const { username } = await (runtime.verifySession ?? verifyOverwolfSession)(
        request.headers.get('x-overwolf-session'),
        requiredEnvironmentValue(runtime, 'OVERWOLF_EXTENSION_ID'),
      );
      const recordedBy = await (runtime.recorder ?? recorderId)(username, requiredEnvironmentValue(runtime, 'RECORDER_ID_SECRET'));

      timing.end('verification');
      const supabase = runtime.createDatabase(
        requiredEnvironmentValue(runtime, 'SUPABASE_URL'),
        requiredEnvironmentValue(runtime, 'SUPABASE_SERVICE_ROLE_KEY'),
      );

      timing.begin('upload_slot');
      const { data: retryAfter, error: slotError } = await supabase.rpc('claim_upload_slot', {
        p_recorded_by: recordedBy,
        p_limit: UPLOAD_LIMIT,
        p_window: UPLOAD_WINDOW,
      });
      timing.end('upload_slot');
      if (slotError) throw slotError;
      if (typeof retryAfter === 'number' && retryAfter > 0) {
        return respond(
          { error: 'Too many matches uploaded; try again later', retryAfter },
          429,
          { 'Retry-After': String(retryAfter) },
        );
      }

      const body = await request.json().catch(() => null) as { playerName?: string; match?: unknown } | null;
      if (!body) return respond({ error: 'A JSON body is required' }, 400);
      const playerName = String(body.playerName ?? '').trim();
      const match = asRecord(body.match);
      if (!playerName) return respond({ error: 'playerName is required' }, 400);
      if (!match) return respond({ error: 'match is required' }, 400);

      const matchUid = readMatchUid(match);
      const playedAt = readPlayedAt(match, runtime.wallNow());
      const halfSeason = readHalfSeason(match);
      const participants = parseParticipants(match);
      const { play_mode_id, map_name } = readMatchContext(match);
      const extended = readExtendedUpload(match, participants);
      const fingerprint = await rosterFingerprint(participants);
      const { rawPayload, performance } = storableMatch(match);

      const now = new Date(runtime.wallNow()).toISOString();
      const playerUid = playerName.toLowerCase();

      timing.begin('writes');
      const { data: player, error: playerError } = await supabase.writePlayer({
        provider: PROVIDER,
        provider_player_uid: playerUid,
        player_name: playerName,
        normalized_name: playerUid,
        updated_at: now,
      });
      if (playerError) throw playerError;
      if (!player) throw new Error('Unable to store player');

      const { data: trackedMatch, error: trackedMatchError } = await supabase.writeMatch({
        player_id: player.id,
        provider: PROVIDER,
        match_uid: matchUid,
        played_at: playedAt,
        raw_payload: rawPayload,
        performance,
        recorded_at: now,
      });
      if (trackedMatchError) throw trackedMatchError;
      if (!trackedMatch) throw new Error('Unable to store tracked match');

      partial = !(await recordTrackedMatchRecorder(supabase.recorders, trackedMatch.id, recordedBy)) || partial;

      await pruneTrackedMatches(supabase, player.id);

      const { data: stored, error: participantsError } = await supabase.rpc('record_match_participants', {
        p_fingerprint: fingerprint,
        p_half_season: halfSeason,
        p_played_at: playedAt,
        p_recorded_by: recordedBy,
        p_players: participants,
        p_play_mode_id: play_mode_id,
        p_map_name: map_name,
      });
      if (participantsError) throw participantsError;

      const extendedStored = extended
        ? await recordExtendedUpload(supabase, { fingerprint, playedAt, extended })
        : null;
      const abilityUsesStored = extended && extended.hero_ability_uses.length > 0
        ? await recordAbilityUses(supabase, { fingerprint, playedAt, extended })
        : null;
      const timelinesStored = extended && extended.hero_timelines.length > 0
        ? await recordHeroTimelines(supabase, { fingerprint, playedAt, extended, recordedBy })
        : null;

      partial = partial || (extended !== null && extendedStored === null)
        || (extended !== null && extended.hero_ability_uses.length > 0 && abilityUsesStored === null)
        || (extended !== null && extended.hero_timelines.length > 0 && timelinesStored === null);
      timing.end('writes');
      timing.begin('cleanup');
      const cleanupSucceeded = await purgeExpiredParticipants(supabase);
      timing.end('cleanup');
      partial = !cleanupSucceeded || partial;

      // `extended` appears only when the app sent the extra fields, so the reply to a shipped overlay is unchanged.
      return respond({
        status: 'ok',
        recorded: 1,
        participants: stored,
        ...(extendedStored || abilityUsesStored !== null || timelinesStored !== null
          ? {
            extended: {
              ...extendedStored,
              ...(abilityUsesStored === null ? {} : { ability_uses: abilityUsesStored }),
              ...(timelinesStored === null ? {} : { hero_timelines: timelinesStored }),
            },
          }
          : {}),
      });
    } catch (error) {
      if (error instanceof IdentityError) return respond({ error: error.message }, error.status);
      if (error instanceof PayloadError) return respond({ error: error.message }, 400);
      return respond({ error: getErrorMessage(error) }, 500);
    } finally {
      timing.complete(status, partial);
    }
  };
}

async function pruneTrackedMatches(
  supabase: UploadDatabase,
  playerId: number,
): Promise<void> {
  // Reads only the rows past the cap, so the delete names a handful of ids however large the cap is.
  const { data: surplusRows, error: surplusError } = await supabase.readSurplus(playerId);
  if (surplusError) throw surplusError;

  const surplusIds = (surplusRows ?? []).map(row => row.id);
  if (surplusIds.length === 0) return;

  const { error: pruneError } = await supabase.deleteSurplus(playerId, surplusIds);
  if (pruneError) throw pruneError;
}

/**
 * Stores the figures and kill feed a newer app adds, through their own function so the scoreboard's
 * stays as shipped overlays call it. The match is already stored, so a failure here is logged and
 * the upload still succeeds without the extras.
 */
async function recordExtendedUpload(
  supabase: UploadDatabase,
  match: { fingerprint: string; playedAt: string; extended: ExtendedUpload },
): Promise<Record<string, unknown> | null> {
  try {
    const { data, error } = await supabase.rpc('record_match_extras', {
      p_fingerprint: match.fingerprint,
      p_played_at: match.playedAt,
      p_recorder_uid: match.extended.recorder_uid,
      p_hero_figures: match.extended.hero_figures,
      p_hero_kills: match.extended.hero_kills,
    });
    if (error) throw error;
    return asRecord(data);
  } catch (error) {
    console.error(`Extended upload not stored: ${getErrorMessage(error)}`);
    return null;
  }
}

/** The recorder's ability and ultimate counts, with the same rule: a failure costs only these rows. */
async function recordAbilityUses(
  supabase: UploadDatabase,
  match: { fingerprint: string; playedAt: string; extended: ExtendedUpload },
): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc('record_match_ability_uses', {
      p_fingerprint: match.fingerprint,
      p_played_at: match.playedAt,
      p_recorder_uid: match.extended.recorder_uid,
      p_ability_uses: match.extended.hero_ability_uses,
    });
    if (error) throw error;
    return typeof data === 'number' ? data : null;
  } catch (error) {
    console.error(`Ability uses not stored: ${getErrorMessage(error)}`);
    return null;
  }
}

/**
 * Each player's anonymous hero timeline, with the same rule: a failure costs only these rows. The
 * recorder hash is stored beside them so the switch-in counts credit the uploader of the timelines.
 */
async function recordHeroTimelines(
  supabase: UploadDatabase,
  match: { fingerprint: string; playedAt: string; extended: ExtendedUpload; recordedBy: string },
): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc('record_match_hero_timelines', {
      p_fingerprint: match.fingerprint,
      p_played_at: match.playedAt,
      p_hero_timelines: match.extended.hero_timelines,
      p_recorded_by: match.recordedBy,
    });
    if (error) throw error;
    return typeof data === 'number' ? data : null;
  } catch (error) {
    console.error(`Hero timelines not stored: ${getErrorMessage(error)}`);
    return null;
  }
}

/**
 * Retention does not depend on the daily schedule being enabled: every upload also sweeps. A failed
 * sweep is logged and does not fail the upload, which has already been stored.
 */
async function purgeExpiredParticipants(supabase: UploadDatabase): Promise<boolean> {
  const { error } = await supabase.rpc('purge_expired_participants');
  if (error) console.error(`Participant retention sweep failed: ${getErrorMessage(error)}`);
  return error === null;
}

function requiredEnvironmentValue(runtime: UploadRuntime, name: string): string {
  const value = runtime.env(name)?.trim();
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  const record = asRecord(error);
  if (!record) return 'Unable to track match history';

  const message = readString(record, 'message') ?? 'Unable to track match history';
  const details = readString(record, 'details');
  const hint = readString(record, 'hint');
  return [message, details, hint].filter(Boolean).join(' ');
}

function readString(value: unknown, key: string): string | undefined {
  const candidate = asRecord(value)?.[key];
  return typeof candidate === 'string' && candidate.trim() ? candidate : undefined;
}

function json(value: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  });
}
