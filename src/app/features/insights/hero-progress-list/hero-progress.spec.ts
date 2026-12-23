import { heroProgressRows } from './hero-progress';
import type { HeroIdentities } from '../hero-identity';

describe('heroProgressRows', () => {
  const identities: HeroIdentities = new Map();
  const minimums = { matches: 10, players: 2 };
  const rowOf = (appearances: number, players?: number, soleRecorderAppearances?: number) =>
    heroProgressRows([{ hero: 'hulk', appearances, players, soleRecorderAppearances }], minimums, identities)[0];

  it('shows both requirements while the hero is short of appearances and uploaders', () => {
    expect(rowOf(4, 1).requirements).toEqual([
      { kind: 'appearances', label: '4 of 10 appearances', status: 'Waiting', percent: 40 },
      { kind: 'uploaders', label: '1 of 2 uploaders', status: 'Waiting', percent: 50 },
    ]);
  });

  it('retains the total appearances after their threshold and shows the exact sole recorder and second waiting', () => {
    const row = rowOf(151, 1, 151);
    expect(row.requirements).toEqual([
      { kind: 'appearances', label: '151 of 10 appearances', status: 'Complete', percent: 100 },
      { kind: 'uploaders', label: '1 of 2 uploaders', status: 'Waiting', percent: 50 },
    ]);
    expect(row.recorderDetails).toEqual([
      'Uploader 1 recorded 151 appearances',
      'Uploader 2 waiting · 0 appearances',
    ]);
  });

  it('does not infer an individual split from a legacy count, a mismatched marker, or several uploaders', () => {
    for (const row of [rowOf(151, 1), rowOf(151, 1, 150), rowOf(4, 2, 4)]) {
      expect(row.recorderDetails).toEqual(['Individual uploader totals unavailable.']);
    }
    expect(rowOf(4, 2).requirements[1]).toEqual({
      kind: 'uploaders', label: '2 of 2 uploaders', status: 'Complete', percent: 100,
    });
  });

  it('shows an unavailable count when historical recorder evidence was not collected', () => {
    expect(rowOf(4).requirements[1]).toEqual({
      kind: 'uploaders', label: 'Uploader count unavailable', status: 'Unavailable', percent: null,
    });
    expect(rowOf(4).recorderDetails).toEqual([]);
  });

  it('counts appearances alone when no player minimum is stated, as in an older answer', () => {
    const [row] = heroProgressRows([{ hero: 'hulk', appearances: 12, players: 1 }], { matches: 10 }, identities);
    expect(row.requirements).toEqual([
      { kind: 'appearances', label: '12 of 10 appearances', status: 'Complete', percent: 100 },
    ]);
    expect(row.recorderDetails).toEqual([]);
  });
});
