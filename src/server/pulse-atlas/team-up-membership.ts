import { PLAY_MODE_IDS } from '../../contracts/play-modes.ts';

const teamUpDirectory = 'https://www.marvelrivals.com/heroes/teamup.html';
const reviews = new Map([
  ['20261224', {
    halfSeasonId: 23,
    effectiveAt: '2026-12-24T09:00:00Z',
    reviewDeadline: '2026-12-31T09:00:00Z',
    patchNotes: 'https://www.marvelrivals.com/gameupdate/20261223/41548_1323725.html',
    supportedModes: [PLAY_MODE_IDS.competitive],
  }],
]);

interface HeroIdentity {
  gameId: number;
  role?: 'Vanguard' | 'Duelist' | 'Strategist';
}

interface Membership {
  id: string;
  revision: number;
  status: 'reviewed' | 'superseded' | 'retired';
  supersededByRevision?: number;
  ability: string;
  owner: HeroIdentity;
  partner: HeroIdentity;
  halfSeasonId: number;
  patch: string;
  modes: number[];
  effectiveAt: string;
  expiresAt: string;
  reviewedAt: string;
  sources: { membership: string; patch: string };
}

interface TeamUpScope {
  halfSeasonId: number;
  trustedPatch: string;
  mode: number;
  at: number;
}

/** The manifest timestamp supplies neither the current game version nor evidence of activation. */
export function teamUpMembershipApplies(entry: Membership, scope: TeamUpScope): boolean {
  return entry.status === 'reviewed' && entry.halfSeasonId === scope.halfSeasonId &&
    entry.patch === scope.trustedPatch && entry.modes.includes(scope.mode) &&
    scope.at >= Date.parse(entry.effectiveAt) && scope.at >= Date.parse(entry.reviewedAt) &&
    scope.at < Date.parse(entry.expiresAt);
}

export function findTeamUpMembershipProblems(data: unknown, catalog: unknown): string[] {
  if (!isRecord(data) || data['schemaVersion'] !== 1 || !Array.isArray(data['relationships'])) {
    return ['expected Team-Up membership schema version 1 and a relationships array'];
  }

  const records: Membership[] = [];
  const problems: string[] = [];
  data['relationships'].forEach((row: unknown, index: number) => {
    const problem = membershipProblem(row, catalog);
    if (problem) {
      problems.push('relationship ' + (index + 1) + ': ' + problem);
    } else {
      records.push(row as Membership);
    }
  });

  const byId = new Map<string, Map<number, Membership>>();
  const keys = new Map<string, string>();
  for (const entry of records) {
    const key = identityKey(entry);
    if (keys.has(key) && keys.get(key) !== entry.id) {
      problems.push(entry.id + ': directional relationship already has another stable ID');
    }
    keys.set(key, entry.id);

    const revisions = byId.get(entry.id) ?? new Map<number, Membership>();
    if (revisions.has(entry.revision)) {
      problems.push(entry.id + ': duplicate revision');
    }
    byId.set(entry.id, revisions.set(entry.revision, entry));
  }

  for (const [id, revisions] of byId) {
    const entries = [...revisions.values()].sort((a, b) => a.revision - b.revision);
    const latest = entries[entries.length - 1];
    for (const entry of entries) {
      if (identityKey(entry) !== identityKey(latest)) {
        problems.push(id + ': a revision changes the directional relationship');
      }
      if (entry.status === 'superseded' && !revisions.has(entry.supersededByRevision!)) {
        problems.push(id + ': superseding revision is missing');
      }
      if (entry !== latest && entry.status !== 'superseded') {
        problems.push(id + ': prior revisions must be explicitly superseded');
      }
    }
  }
  return problems;
}

function membershipProblem(row: unknown, catalog: unknown): string | undefined {
  if (!isRecord(row)) return 'expected an object';

  const { id, revision, status, supersededByRevision, ability, owner, partner, halfSeasonId, patch,
    modes, effectiveAt, expiresAt, reviewedAt, sources } = row;

  if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
    typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1 ||
    typeof ability !== 'string' || !ability.trim()) {
    return 'invalid stable ID, revision or ability name';
  }
  if (status !== 'reviewed' && status !== 'superseded' && status !== 'retired') {
    return 'invalid review status';
  }
  if (status === 'superseded'
    ? typeof supersededByRevision !== 'number' || !Number.isSafeInteger(supersededByRevision) || supersededByRevision <= revision
    : supersededByRevision !== undefined) {
    return 'invalid superseding revision';
  }
  const ownerBase = knownIdentityBase(owner, catalog);
  const partnerBase = knownIdentityBase(partner, catalog);
  if (ownerBase === undefined || partnerBase === undefined || ownerBase === partnerBase) {
    return 'unknown, unresolved or repeated hero game ID or role form';
  }
  const release = typeof patch === 'string' ? reviews.get(patch) : undefined;
  if (!release || halfSeasonId !== release.halfSeasonId || !Array.isArray(modes) || modes.length === 0 ||
    new Set(modes).size !== modes.length || modes.some((mode) => !release.supportedModes.some((supported) => supported === mode))) {
    return 'unknown or unreviewed patch, half-season or mode';
  }
  if (!validUtc(effectiveAt) || !validUtc(expiresAt) || !validUtc(reviewedAt) ||
    effectiveAt < release.effectiveAt || expiresAt > release.reviewDeadline ||
    reviewedAt < effectiveAt || reviewedAt >= expiresAt) {
    return 'invalid reviewed UTC window';
  }
  if (!isRecord(sources) || sources['membership'] !== teamUpDirectory || sources['patch'] !== release.patchNotes) {
    return 'missing first-party membership or patch evidence';
  }
  return undefined;
}

function identityKey(entry: Membership): string {
  return [entry.owner.gameId, entry.partner.gameId, entry.ability.trim().toLowerCase()].join(':');
}

function knownIdentityBase(value: unknown, catalog: unknown): number | undefined {
  if (!isRecord(value) || !Number.isSafeInteger(value['gameId']) || !Array.isArray(catalog)) {
    return undefined;
  }
  const match = catalog.find((hero: unknown) => {
    if (!isRecord(hero) || typeof hero['gameId'] !== 'number') return false;
    const forms = hero['gameIdVariants'];
    if (Array.isArray(forms) && forms.length > 0) {
      return typeof value['role'] === 'string' && forms.some((form: unknown) =>
        isRecord(form) && form['gameId'] === value['gameId'] && form['role'] === value['role']);
    }
    return hero['gameId'] === value['gameId'] && value['role'] === undefined;
  });
  return match?.gameId;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validUtc(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value.replace('Z', '.000Z');
}
