import type { LinkedPlayer } from '../../app/core/auth/linked-player.types.ts';
import { parseMediaDefaults, type MediaDefaults, type MediaDefaultsChange } from '../../app/core/auth/media-defaults.types.ts';
import type { DataJobDetail, DataJobKey, DataJobStatus } from '../../contracts/admin-data-jobs.model.ts';
import { beginResultOf, dataJobStatusesOf, type BeginDataJobResult } from '../../contracts/admin-data-jobs.parse.ts';
import type { SessionTokens } from './auth-cookies.ts';
import type { OwnDashboardLine, OwnFigureLine } from '../account/own-dashboard.ts';
import type { UploadedMatch } from '../hero-progress/hero-progress.ts';
import { NO_HERO_XP_CARRY, type HeroXpCarry, type HeroXpCarryOver } from '../hero-progress/hero-xp-carry.ts';

/** What the account page shows. It never carries the user's id. */
interface Account {
  email: string | null;
  provider: string;
  createdAt: string;
}

export interface ResolvedSession {
  account: Account;
  /** The tokens to keep. They differ from the ones passed in when the access token had expired. */
  tokens: SessionTokens;
}

type OAuthProvider = 'discord';

export type RedeemResult =
  | { status: 'linked'; player: LinkedPlayer }
  /** Wrong, used and expired codes are not told apart. */
  | { status: 'invalid' }
  | { status: 'rate-limited'; retryAfterSeconds: number };

export type RecordsOptInResult =
  | { status: 'saved'; showInRecords: boolean }
  /** Turning it on needs a link; nothing was written. */
  | { status: 'not-linked' };

export type OwnDashboardRead =
  | { linked: false }
  | { linked: true; player: LinkedPlayer; truncated: boolean; lines: OwnDashboardLine[] };

export type OwnHeroProgressRead = { linked: false } | { linked: true; matches: UploadedMatch[]; carry: HeroXpCarry };

/**
 * Everything the account routes need from Supabase Auth, so the routes can be tested without a
 * network and without `@supabase/supabase-js`, which must stay out of the browser bundle.
 */
export interface AuthGateway {
  /** The address to send the browser to, and the PKCE verifier that must come back with the code. */
  authorizeUrl(provider: OAuthProvider, redirectTo: string): Promise<{ url: string; verifier: string }>;
  /**
   * The tokens for a sign-in code, or undefined when Supabase refuses the code. A first sign-in also
   * creates the account's `profiles` row.
   */
  exchangeCode(code: string, verifier: string): Promise<SessionTokens | undefined>;
  /** The signed-in account, refreshing an expired access token, or undefined when the session is invalid. */
  resolve(tokens: SessionTokens): Promise<ResolvedSession | undefined>;
  /** Ends this session at Supabase. Never throws: the caller clears its cookie either way. */
  signOut(tokens: SessionTokens): Promise<void>;
  /**
   * Deletes the signed-in account for good, and its `profiles` row with it. Returns `not-signed-in`
   * when the session is not valid, so nobody can delete an account they do not hold a session for.
   */
  deleteAccount(tokens: SessionTokens): Promise<'deleted' | 'not-signed-in'>;
  /**
   * The player the account is linked to, or null when it is not. Never throws: a header label is not
   * worth failing a page for, so a Supabase that cannot answer reads as "not linked".
   */
  linkedPlayer(tokens: SessionTokens): Promise<LinkedPlayer | null>;
  /** Spends a canonical link code for the account the (already verified) tokens belong to. */
  redeemLinkCode(tokens: SessionTokens, code: string): Promise<RedeemResult>;
  /** Removes the account's link. Removing none is not an error. */
  unlinkPlayer(tokens: SessionTokens): Promise<void>;
  /**
   * Whether the account switched "Show me in Pulse Records" on. Row-level security lets the account read
   * its own row only, and no row reads as off. Throws AuthUnavailableError when the database cannot
   * answer, which must not be shown as "off": the page would then claim a name is hidden that may not be.
   */
  readRecordsOptIn(tokens: SessionTokens): Promise<boolean>;
  /**
   * Switches the setting for the account the tokens belong to, and for no other: the database function
   * takes no account id. The database also switches it off whenever the link ends or is replaced.
   */
  setRecordsOptIn(tokens: SessionTokens, show: boolean): Promise<RecordsOptInResult>;
  /**
   * The account's hero video and sound defaults, off when it has chosen none, or null when they cannot be
   * read. Never throws: they only decide how a page opens, so a Supabase that cannot answer leaves pages
   * as they are for a signed-out visitor.
   */
  readMediaDefaults(tokens: SessionTokens): Promise<MediaDefaults | null>;
  /**
   * Saves the defaults the change names for the account the tokens belong to, and for no other: the
   * database function takes no account id. Returns both defaults as stored. Throws AuthUnavailableError
   * when the database cannot answer.
   */
  setMediaDefaults(tokens: SessionTokens, change: MediaDefaultsChange): Promise<MediaDefaults>;
  /**
   * The newest matches the account's link can prove are its own (capped by the database), or that it
   * has no link. The database decides whose lines these are; nothing here says whose to read.
   */
  readOwnDashboard(tokens: SessionTokens): Promise<OwnDashboardRead>;
  /**
   * Every match the account's link can prove is its own and `participants` still holds, oldest first, or
   * that it has no link: the facts `heroProgressTracks` works hero levels out from. The database decides
   * whose lines these are, and no level is ever read from the client.
   */
  readOwnHeroProgressMatches(tokens: SessionTokens): Promise<OwnHeroProgressRead>;
  /**
   * Whether the database says the account is a site administrator (`public.is_admin()`, ADR-0005).
   * Asked of the database on every call and never remembered, so a revoked admin is refused at once.
   * Throws AuthUnavailableError when the database cannot answer, which is not the same as "no".
   */
  isAdmin(tokens: SessionTokens): Promise<boolean>;
  /**
   * Opens an audit row for a run of the job, or says why it cannot start (a run is open, or the
   * cooldown has not passed). The row is committed when this returns, so nothing the job does
   * afterwards can erase it. The database checks the administrator and the job key again.
   */
  beginDataJob(tokens: SessionTokens, job: DataJobKey): Promise<BeginDataJobResult>;
  /**
   * Runs the rebuild the open run names and closes the run, in one transaction. Resolves to the
   * number of half-seasons rebuilt. A rebuild that fails, or that the database's time limit stops,
   * throws, and the run stays open for `finishDataJob`.
   */
  runRebuildJob(tokens: SessionTokens, runId: number): Promise<number>;
  /** Closes the administrator's own open run with how it ended. False when there was none to close. */
  finishDataJob(
    tokens: SessionTokens,
    runId: number,
    outcome: 'succeeded' | 'failed',
    detail: DataJobDetail,
  ): Promise<boolean>;
  /** Each job's last scheduled run, last manual run, and whether it can start now. */
  readDataJobs(tokens: SessionTokens): Promise<DataJobStatus[]>;
}

/** Supabase could not be asked: it is not configured, unreachable, or answered with a server error. */
export class AuthUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthUnavailableError';
  }
}

type AuthEnv = Readonly<Record<string, string | undefined>>;

const REQUEST_TIMEOUT_MS = 5000;
/**
 * A rebuild may take as long as the database lets it, which for the signed-in role is 8 seconds. Waiting
 * a little longer than that means the answer is the database's own (done, or timed out) rather than a
 * dropped connection.
 */
const REBUILD_TIMEOUT_MS = 12000;

/**
 * Talks to Supabase Auth and PostgREST over plain `fetch` with the publishable key and the user's own
 * token, so row-level security decides what each call may touch. The service-role key is used for one
 * call only: deleting the account, which Supabase offers to no other key.
 * PKCE (a one-time secret that proves the browser finishing a sign-in is the one that started it) is
 * done by hand, because the library keeps its secret in browser storage.
 */
export function createSupabaseAuthGateway(env: AuthEnv, fetcher: typeof fetch = fetch): AuthGateway {
  const baseUrl = env['SUPABASE_URL']?.trim().replace(/\/+$/, '');
  const publishableKey = env['SUPABASE_PUBLISHABLE_KEY']?.trim();

  if (!baseUrl || !publishableKey) {
    throw new AuthUnavailableError('Sign-in is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.');
  }

  const call = async (
    path: string,
    init: RequestInit,
    accessToken?: string,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<Response> => {
    try {
      return await fetcher(`${baseUrl}${path}`, {
        ...init,
        headers: {
          apikey: publishableKey,
          'content-type': 'application/json',
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
          ...init.headers,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new AuthUnavailableError('Supabase Auth could not be reached');
    }
  };

  /**
   * A 4xx means the credentials were refused. A 5xx, or a 429 (Supabase limits Auth calls per IP and
   * every call comes from our few servers), means Supabase is unwell: nobody is signed out for it.
   */
  const refused = (response: Response): boolean => {
    if (response.status >= 500 || response.status === 429) {
      throw new AuthUnavailableError(`Supabase Auth answered ${response.status}`);
    }

    return !response.ok;
  };

  const refresh = async (refreshToken: string): Promise<{ tokens: SessionTokens; user: unknown } | undefined> => {
    const response = await call('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: refreshToken }),
    });

    if (refused(response)) {
      return undefined;
    }

    const body = (await response.json()) as Record<string, unknown>;
    const tokens = tokensOf(body);

    return tokens ? { tokens, user: body['user'] } : undefined;
  };

  const ensureProfile = async (userId: string, accessToken: string): Promise<void> => {
    try {
      const response = await call(
        '/rest/v1/profiles?on_conflict=user_id',
        {
          method: 'POST',
          headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({ user_id: userId }),
        },
        accessToken,
      );

      if (!response.ok) {
        console.warn(`The profile row could not be created (status ${response.status})`);
      }
    } catch (error) {
      // The account page does not need the row yet, so a failure here must not sign anyone out.
      console.warn('The profile row could not be created', error instanceof Error ? error.message : error);
    }
  };

  /** The user behind the tokens, refreshing an expired access token. Undefined when the session is invalid. */
  const verify = async (
    tokens: SessionTokens,
  ): Promise<{ id: string; account: Account; tokens: SessionTokens } | undefined> => {
    let current = tokens;
    const userResponse = await call('/auth/v1/user', { method: 'GET' }, current.accessToken);
    let user: unknown;

    if (refused(userResponse)) {
      const refreshed = await refresh(current.refreshToken);

      if (!refreshed) {
        return undefined;
      }

      current = refreshed.tokens;
      user = refreshed.user;
    } else {
      user = await userResponse.json();
    }

    const found = accountOf(user);

    return found && { ...found, tokens: current };
  };

  /** Calls a database function as the signed-in user, so row-level security and `auth.uid()` apply. */
  const rpc = async (
    name: string,
    args: Record<string, unknown>,
    accessToken: string,
    timeoutMs?: number,
  ): Promise<unknown> => {
    const response = await call(
      `/rest/v1/rpc/${name}`,
      { method: 'POST', body: JSON.stringify(args) },
      accessToken,
      timeoutMs,
    );

    if (!response.ok) {
      throw new AuthUnavailableError(`Supabase answered ${response.status} to ${name}`);
    }

    // A function that returns nothing answers with an empty body (204, or 200 on older PostgREST).
    const text = await response.text();

    return text ? JSON.parse(text) : undefined;
  };

  return {
    async authorizeUrl(provider, redirectTo) {
      const verifier = randomToken();
      const params = new URLSearchParams({
        provider,
        redirect_to: redirectTo,
        code_challenge: await challengeFor(verifier),
        code_challenge_method: 's256',
      });

      return { url: `${baseUrl}/auth/v1/authorize?${params}`, verifier };
    },

    async exchangeCode(code, verifier) {
      const response = await call('/auth/v1/token?grant_type=pkce', {
        method: 'POST',
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });

      if (refused(response)) {
        return undefined;
      }

      const body = (await response.json()) as Record<string, unknown>;
      const tokens = tokensOf(body);
      const found = accountOf(body['user']);

      if (tokens && found) {
        await ensureProfile(found.id, tokens.accessToken);
      }

      return tokens;
    },

    async resolve(tokens) {
      const verified = await verify(tokens);

      return verified && { account: verified.account, tokens: verified.tokens };
    },

    async deleteAccount(tokens) {
      const serviceRoleKey = env['SUPABASE_SERVICE_ROLE_KEY']?.trim();

      if (!serviceRoleKey) {
        throw new AuthUnavailableError('Account deletion is not configured. Set SUPABASE_SERVICE_ROLE_KEY.');
      }

      const verified = await verify(tokens);

      if (!verified) {
        return 'not-signed-in';
      }

      const response = await call(`/auth/v1/admin/users/${encodeURIComponent(verified.id)}`, {
        method: 'DELETE',
        headers: { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}` },
        body: JSON.stringify({ should_soft_delete: false }),
      });

      // Only Supabase's own "no such user" counts as already gone; a 404 from a wrong address does not.
      if (!response.ok && !(response.status === 404 && (await errorCodeOf(response)) === 'user_not_found')) {
        throw new AuthUnavailableError(`Supabase Auth refused the account deletion with ${response.status}`);
      }

      return 'deleted';
    },

    async linkedPlayer(tokens) {
      try {
        const response = await call(
          '/rest/v1/player_links?select=player_name,avatar_url&limit=1',
          { method: 'GET' },
          tokens.accessToken,
        );

        return response.ok ? linkedPlayerOf(await response.json()) : failedLinkRead(response.status);
      } catch (error) {
        return failedLinkRead(error instanceof Error ? error.message : 'unknown error');
      }
    },

    async redeemLinkCode(tokens, code) {
      return redeemResultOf(await rpc('redeem_link_code', { p_code: code }, tokens.accessToken));
    },

    async unlinkPlayer(tokens) {
      await rpc('unlink_player', {}, tokens.accessToken);
    },

    async readRecordsOptIn(tokens) {
      const response = await call(
        '/rest/v1/account_settings?select=show_in_records&limit=1',
        { method: 'GET' },
        tokens.accessToken,
      );

      if (!response.ok) {
        throw new AuthUnavailableError(`Supabase answered ${response.status} to the Pulse Records setting read`);
      }

      const rows = (await response.json()) as unknown;

      // No row is the default, off. Anything else that is not a boolean is not an answer, and must not read as one.
      if (Array.isArray(rows) && rows.length === 0) {
        return false;
      }

      const saved = Array.isArray(rows) ? (rows[0] as { show_in_records?: unknown } | null)?.show_in_records : undefined;

      if (typeof saved !== 'boolean') {
        throw new AuthUnavailableError('Supabase answered the Pulse Records setting read with an unknown shape');
      }

      return saved;
    },

    async setRecordsOptIn(tokens, show) {
      return recordsOptInResultOf(await rpc('set_records_opt_in', { p_show: show }, tokens.accessToken), show);
    },

    async readMediaDefaults(tokens) {
      try {
        const response = await call(
          '/rest/v1/account_settings?select=hero_video_default,sound_default&limit=1',
          { method: 'GET' },
          tokens.accessToken,
        );

        return response.ok ? mediaDefaultsOf(await response.json()) : failedMediaDefaultsRead(response.status);
      } catch (error) {
        return failedMediaDefaultsRead(error instanceof Error ? error.message : 'unknown error');
      }
    },

    async setMediaDefaults(tokens, change) {
      return savedMediaDefaultsOf(
        await rpc('set_media_defaults', { p_hero_video: change.heroVideo ?? null, p_sound: change.sound ?? null }, tokens.accessToken),
        change,
      );
    },

    async readOwnDashboard(tokens) {
      return dashboardReadOf(await rpc('read_own_dashboard', {}, tokens.accessToken));
    },

    async readOwnHeroProgressMatches(tokens) {
      return heroProgressReadOf(await rpc('read_own_hero_progress_matches', {}, tokens.accessToken));
    },

    async isAdmin(tokens) {
      const answer = await rpc('is_admin', {}, tokens.accessToken);

      if (typeof answer !== 'boolean') {
        throw new AuthUnavailableError('Supabase answered is_admin with an unknown shape');
      }

      return answer;
    },

    async beginDataJob(tokens, job) {
      const begun = beginResultOf(await rpc('admin_begin_run', { p_job: job }, tokens.accessToken));

      if (!begun) {
        throw new AuthUnavailableError('Supabase answered admin_begin_run with an unknown shape');
      }

      return begun;
    },

    async runRebuildJob(tokens, runId) {
      const answer = await rpc('admin_run_rebuild', { p_run_id: runId }, tokens.accessToken, REBUILD_TIMEOUT_MS);
      const halfSeasons = (answer as { halfSeasons?: unknown } | null)?.halfSeasons;

      if (typeof halfSeasons !== 'number' || !Number.isInteger(halfSeasons) || halfSeasons < 0) {
        throw new AuthUnavailableError('Supabase answered admin_run_rebuild with an unknown shape');
      }

      return halfSeasons;
    },

    async finishDataJob(tokens, runId, outcome, detail) {
      const closed = await rpc(
        'admin_finish_run',
        { p_run_id: runId, p_outcome: outcome, p_detail: detail },
        tokens.accessToken,
      );

      if (typeof closed !== 'boolean') {
        throw new AuthUnavailableError('Supabase answered admin_finish_run with an unknown shape');
      }

      return closed;
    },

    async readDataJobs(tokens) {
      const statuses = dataJobStatusesOf(await rpc('admin_data_jobs_status', {}, tokens.accessToken));

      if (!statuses) {
        throw new AuthUnavailableError('Supabase answered admin_data_jobs_status with an unknown shape');
      }

      return statuses;
    },

    async signOut(tokens) {
      try {
        await call('/auth/v1/logout?scope=local', { method: 'POST' }, tokens.accessToken);
      } catch (error) {
        console.warn('Supabase sign-out failed', error instanceof Error ? error.message : error);
      }
    },
  };
}

async function errorCodeOf(response: Response): Promise<unknown> {
  try {
    return ((await response.json()) as { error_code?: unknown } | null)?.error_code;
  } catch {
    return undefined;
  }
}

function tokensOf(body: Record<string, unknown>): SessionTokens | undefined {
  const accessToken = body['access_token'];
  const refreshToken = body['refresh_token'];

  return typeof accessToken === 'string' && typeof refreshToken === 'string' && accessToken && refreshToken
    ? { accessToken, refreshToken }
    : undefined;
}

function accountOf(user: unknown): { id: string; account: Account } | undefined {
  const record = user as {
    id?: unknown;
    email?: unknown;
    created_at?: unknown;
    app_metadata?: { provider?: unknown };
  } | null;

  if (typeof record?.id !== 'string' || typeof record.created_at !== 'string') {
    return undefined;
  }

  return {
    id: record.id,
    account: {
      email: typeof record.email === 'string' && record.email ? record.email : null,
      provider: typeof record.app_metadata?.provider === 'string' ? record.app_metadata.provider : 'unknown',
      createdAt: record.created_at,
    },
  };
}

function failedLinkRead(reason: string | number): null {
  console.warn('The linked player could not be read:', reason);

  return null;
}

function linkedPlayerOf(rows: unknown): LinkedPlayer | null {
  const row = Array.isArray(rows)
    ? (rows[0] as { player_name?: unknown; avatar_url?: unknown } | undefined)
    : undefined;

  return typeof row?.player_name === 'string' && row.player_name
    ? { name: row.player_name, avatarUrl: typeof row.avatar_url === 'string' && row.avatar_url ? row.avatar_url : null }
    : null;
}

function redeemResultOf(answer: unknown): RedeemResult {
  const result = answer as { status?: unknown; name?: unknown; avatarUrl?: unknown; retryAfter?: unknown } | null;

  switch (result?.status) {
    case 'linked':
      if (typeof result.name === 'string') {
        return {
          status: 'linked',
          player: { name: result.name, avatarUrl: typeof result.avatarUrl === 'string' ? result.avatarUrl : null },
        };
      }

      break;
    case 'invalid':
      return { status: 'invalid' };
    case 'rate_limited':
      return {
        status: 'rate-limited',
        retryAfterSeconds: typeof result.retryAfter === 'number' ? result.retryAfter : 60,
      };
  }

  throw new AuthUnavailableError('Supabase answered redeem_link_code with an unknown shape');
}

function recordsOptInResultOf(answer: unknown, asked: boolean): RecordsOptInResult {
  const result = answer as { status?: unknown; showInRecords?: unknown } | null;

  // The saved value must be the one asked for, so a function that answered something else is never shown as saved.
  if (result?.status === 'saved' && result.showInRecords === asked) {
    return { status: 'saved', showInRecords: asked };
  }

  if (result?.status === 'not_linked' && asked) {
    return { status: 'not-linked' };
  }

  throw new AuthUnavailableError('Supabase answered set_records_opt_in with an unknown shape');
}

function failedMediaDefaultsRead(reason: string | number): null {
  console.warn('The media defaults could not be read:', reason);

  return null;
}

/** No row is the default, both off. A row that is not two booleans is not an answer, and must not read as one. */
function mediaDefaultsOf(rows: unknown): MediaDefaults | null {
  if (!Array.isArray(rows)) {
    return failedMediaDefaultsRead('an unknown shape');
  }

  if (rows.length === 0) {
    return { heroVideo: false, sound: false };
  }

  const row = rows[0] as { hero_video_default?: unknown; sound_default?: unknown } | null;
  const read = parseMediaDefaults({ heroVideo: row?.hero_video_default, sound: row?.sound_default });

  return read ?? failedMediaDefaultsRead('an unknown shape');
}

function savedMediaDefaultsOf(answer: unknown, asked: MediaDefaultsChange): MediaDefaults {
  const result = answer as { status?: unknown } | null;
  const saved = parseMediaDefaults(answer);

  // A default that was asked for must come back as asked, so a function that answered otherwise is never shown as saved.
  if (
    result?.status === 'saved' &&
    saved &&
    (asked.heroVideo === undefined || saved.heroVideo === asked.heroVideo) &&
    (asked.sound === undefined || saved.sound === asked.sound)
  ) {
    return saved;
  }

  throw new AuthUnavailableError('Supabase answered set_media_defaults with an unknown shape');
}

function dashboardReadOf(answer: unknown): OwnDashboardRead {
  const read = answer as {
    linked?: unknown;
    name?: unknown;
    avatarUrl?: unknown;
    truncated?: unknown;
    lines?: unknown;
  } | null;

  if (read?.linked === false) {
    return { linked: false };
  }

  if (read?.linked === true && typeof read.name === 'string' && Array.isArray(read.lines)) {
    return {
      linked: true,
      player: { name: read.name, avatarUrl: typeof read.avatarUrl === 'string' && read.avatarUrl ? read.avatarUrl : null },
      truncated: read.truncated === true,
      lines: read.lines.flatMap((line) => dashboardLineOf(line) ?? []),
    };
  }

  throw new AuthUnavailableError('Supabase answered read_own_dashboard with an unknown shape');
}

/** A line whose time cannot be read is dropped: it can be placed nowhere in a history. */
function dashboardLineOf(raw: unknown): OwnDashboardLine | undefined {
  const line = raw as Record<string, unknown> | null;

  if (typeof line?.['playedAt'] !== 'string' || Number.isNaN(Date.parse(line['playedAt']))) {
    return undefined;
  }

  return {
    playedAt: line['playedAt'],
    heroId: numberOrNull(line['heroId']),
    kills: numberOrNull(line['kills']),
    deaths: numberOrNull(line['deaths']),
    assists: numberOrNull(line['assists']),
    finalHits: numberOrNull(line['finalHits']),
    isWin: typeof line['isWin'] === 'boolean' ? line['isWin'] : null,
    playModeId: numberOrNull(line['playModeId']),
    mapName: typeof line['mapName'] === 'string' && line['mapName'] ? line['mapName'] : null,
    ...(typeof line['durationBand'] === 'number' && Number.isInteger(line['durationBand']) &&
      line['durationBand'] >= 0 && line['durationBand'] <= 3 ? { durationBand: line['durationBand'] } : {}),
    figures: Array.isArray(line['figures']) ? line['figures'].flatMap((figure) => figureOf(figure) ?? []) : [],
  };
}

function heroProgressReadOf(answer: unknown): OwnHeroProgressRead {
  const read = answer as { linked?: unknown; matches?: unknown; carry?: unknown } | null;

  if (read?.linked === false) {
    return { linked: false };
  }

  if (read?.linked === true && Array.isArray(read.matches)) {
    return { linked: true, matches: read.matches.flatMap((match) => uploadedMatchOf(match) ?? []), carry: heroXpCarryOf(read.carry) };
  }

  throw new AuthUnavailableError('Supabase answered read_own_hero_progress_matches with an unknown shape');
}

/** What the purge froze for the account. A function that predates it answers no `carry`, which is nothing frozen. */
function heroXpCarryOf(raw: unknown): HeroXpCarry {
  const carry = raw as Record<string, unknown> | null;

  if (!carry || typeof carry !== 'object') {
    return NO_HERO_XP_CARRY;
  }

  return {
    overs: Array.isArray(carry['heroes']) ? carry['heroes'].flatMap((over) => heroXpCarryOverOf(over) ?? []) : [],
    lastBonusWinAt: millisecondsOf(carry['lastBonusWinAt']),
    lastCountedAt: millisecondsOf(carry['lastCountedAt']),
  };
}

/** A total with no readable hero or half-season cannot be given to a hero, so it is dropped; a missing amount is nothing earned. */
function heroXpCarryOverOf(raw: unknown): HeroXpCarryOver | undefined {
  const over = raw as Record<string, unknown> | null;
  const halfSeason = numberOrNull(over?.['halfSeason']);
  const heroId = numberOrNull(over?.['heroId']);

  return halfSeason === null || heroId === null
    ? undefined
    : {
        halfSeason,
        heroId,
        baseXp: numberOrNull(over?.['baseXp']) ?? 0,
        timeXp: numberOrNull(over?.['timeXp']) ?? 0,
        bonusXp: numberOrNull(over?.['bonusXp']) ?? 0,
      };
}

function millisecondsOf(value: unknown): number | null {
  const milliseconds = typeof value === 'string' ? Date.parse(value) : Number.NaN;

  return Number.isNaN(milliseconds) ? null : milliseconds;
}

/** A match with no key or no end time cannot be placed in the run of matches the bonuses follow, so it is dropped. */
function uploadedMatchOf(raw: unknown): UploadedMatch | undefined {
  const match = raw as Record<string, unknown> | null;
  const endedAt = typeof match?.['playedAt'] === 'string' ? Date.parse(match['playedAt']) : Number.NaN;

  if (typeof match?.['matchKey'] !== 'string' || !match['matchKey'] || Number.isNaN(endedAt)) {
    return undefined;
  }

  return {
    matchKey: match['matchKey'],
    endedAt,
    isWin: typeof match['isWin'] === 'boolean' ? match['isWin'] : null,
    playModeId: numberOrNull(match['playModeId']),
    halfSeason: numberOrNull(match['halfSeason']),
    heroId: numberOrNull(match['heroId']),
    figures: Array.isArray(match['figures']) ? match['figures'].flatMap((figure) => figureOf(figure) ?? []) : [],
  };
}

function figureOf(raw: unknown): OwnFigureLine | undefined {
  const figure = raw as Record<string, unknown> | null;
  const heroId = numberOrNull(figure?.['heroId']);

  return heroId === null
    ? undefined
    : {
        heroId,
        seconds: numberOrNull(figure?.['seconds']),
        damage: numberOrNull(figure?.['damage']),
        healing: numberOrNull(figure?.['healing']),
        blocked: numberOrNull(figure?.['blocked']),
      };
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 48 random bytes, which is 64 characters and inside the 43 to 128 that PKCE allows. */
function randomToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(48)));
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));

  return base64Url(new Uint8Array(digest));
}
