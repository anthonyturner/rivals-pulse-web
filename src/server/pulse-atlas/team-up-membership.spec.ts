import curated from '../../../data/pulse-atlas/team-up-membership.json';
import catalog from '../../../data/pulse-atlas/hero-game-ids.json';
import { findTeamUpMembershipProblems, teamUpMembershipApplies } from './team-up-membership';

const current = { ...curated.relationships[0], status: 'reviewed' as const };
const scope = {
  halfSeasonId: 23, trustedPatch: '20261224', mode: 1, at: Date.parse('2026-12-26T12:00:00Z'),
};

describe('reviewed Team-Up membership', () => {
  it('accepts the reviewed source and requires a matching patch, season and mode in its window', () => {
    expect(findTeamUpMembershipProblems(curated, catalog)).toEqual([]);
    expect(teamUpMembershipApplies(current, scope)).toBeTrue();
    for (const incorrect of [
      { trustedPatch: '' }, { trustedPatch: '20261225' }, { halfSeasonId: 22 }, { mode: 0 },
      { at: Date.parse(current.effectiveAt) }, { at: Date.parse(current.expiresAt) },
    ]) {
      expect(teamUpMembershipApplies(current, { ...scope, ...incorrect })).toBeFalse();
    }
    expect(teamUpMembershipApplies({ ...current, status: 'retired' }, scope)).toBeFalse();
  });

  it('checks scope, strict UTC dates, source, hero identities and role forms', () => {
    for (const invalid of [
      { patch: '20261225' }, { halfSeasonId: 24 }, { modes: [0] }, { modes: [1, 1] },
      { expiresAt: current.effectiveAt }, { expiresAt: '2027-01-01T00:00:00Z' },
      { reviewedAt: '2026-12-32T00:00:00Z' }, { sources: {} }, { owner: { gameId: 1071 } },
      { owner: { gameId: 1057 } }, { owner: { gameId: 10570 } },
      { owner: { gameId: 10573, role: 'Duelist' } }, { owner: { gameId: 10573 } },
      { owner: current.partner },
    ]) {
      expect(findTeamUpMembershipProblems({
        schemaVersion: 1, relationships: [{ ...current, ...invalid }],
      }, catalog)).withContext(JSON.stringify(invalid)).not.toEqual([]);
    }
    expect(findTeamUpMembershipProblems({ schemaVersion: 1, relationships: [{
      ...current, owner: { gameId: 10573, role: 'Strategist' },
    }] }, catalog)).toEqual([]);
    expect(findTeamUpMembershipProblems({ relationships: [] }, catalog).length).toBeGreaterThan(0);
  });

  it('requires explicit supersession and rejects conflicting or malformed revisions', () => {
    const superseded = { ...current, status: 'superseded', supersededByRevision: 2 };
    const retired = { ...current, revision: 2, status: 'retired' };
    const validate = (...relationships: unknown[]) => findTeamUpMembershipProblems({ schemaVersion: 1, relationships }, catalog);
    expect(validate(superseded, retired)).toEqual([]);
    expect(validate(superseded, retired, { ...current, revision: 3 })).toEqual([]);
    for (const rows of [
      [current, current], [current, retired], [superseded], [superseded, { ...retired, partner: current.owner }],
      [current, { ...current, id: 'different-id' }], [null],
    ]) {
      expect(validate(...rows)).not.toEqual([]);
    }
  });
});
