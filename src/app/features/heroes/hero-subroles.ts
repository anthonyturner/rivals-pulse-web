import seed from '../../../../data/pulse-atlas/hero-subroles.json';
import type { Hero, HeroRole } from './hero.model';

const SUBROLE_LABELS = {
  anchor: 'Anchor',
  dive: 'Dive',
  brawl: 'Brawl',
  poke: 'Poke',
  healer: 'Healer',
  utility: 'Utility',
} as const;

type Subrole = keyof typeof SUBROLE_LABELS;
type CombatRole = Exclude<HeroRole, 'Multi-Role'>;

const ROLE_CODES: Readonly<Record<CombatRole, readonly Subrole[]>> = {
  Vanguard: ['anchor', 'dive', 'brawl'],
  Duelist: ['dive', 'poke', 'brawl'],
  Strategist: ['healer', 'utility'],
};

const FORM_ROLES: readonly CombatRole[] = ['Vanguard', 'Duelist', 'Strategist'];

// The desktop healer classification identifies these three Strategists as off-healers independently of their playstyle.
const OFF_HEALERS = new Set(['adam-warlock', 'loki', 'mantis']);

function labelFor(role: CombatRole, value: string | undefined): string | null {
  const code = ROLE_CODES[role].find((candidate) => candidate === value);
  if (!code) {
    return null;
  }

  const label = SUBROLE_LABELS[code];
  return role === 'Vanguard' ? `${label} Tank` : label;
}

function formLabel(hero: Pick<Hero, 'id' | 'role'>, role: CombatRole): string | null {
  const entry = seed.data.find((candidate) =>
    candidate.heroId === hero.id &&
    (candidate.role === role || (hero.role !== 'Multi-Role' && candidate.role === undefined)),
  );

  if (!entry) {
    return null;
  }

  const primary = labelFor(role, entry.subrole);
  if (!primary) {
    return null;
  }

  const labels = [primary];
  const secondary = labelFor(role, entry.secondary);
  if (secondary && secondary !== primary) {
    labels.push(secondary);
  }
  if (role === 'Strategist' && OFF_HEALERS.has(hero.id)) {
    labels.push('Off Healer');
  }

  return labels.join(' · ');
}

/** One label for an individual role, or a labeled line for every rated form of a multi-role hero. */
export function heroSubroleLabels(hero: Pick<Hero, 'id' | 'role'>, role: HeroRole): readonly string[] {
  if (role === 'Multi-Role') {
    return hero.role === 'Multi-Role'
      ? FORM_ROLES.flatMap((form) => {
          const label = formLabel(hero, form);
          return label ? [`${form}: ${label}`] : [];
        })
      : [];
  }

  if (hero.role !== role && hero.role !== 'Multi-Role') {
    return [];
  }

  const label = formLabel(hero, role);
  return label ? [label] : [];
}
