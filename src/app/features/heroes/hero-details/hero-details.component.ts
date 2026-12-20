import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Input,
  OnChanges,
  SimpleChanges,
  signal,
} from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';

import { HeroBuildSignalsComponent } from '../hero-build-signals/hero-build-signals.component';
import { HeroCommunityCountersComponent } from '../hero-community-counters/hero-community-counters.component';
import { HeroCommunityStatsComponent } from '../hero-community-stats/hero-community-stats.component';
import { HeroKillFeedComponent } from '../hero-kill-feed/hero-kill-feed.component';
import { HeroPosterBackdropComponent } from '../hero-poster-backdrop/hero-poster-backdrop.component';
import { HeroSwitchInsComponent } from '../hero-switch-ins/hero-switch-ins.component';
import { HeroVideosComponent } from '../hero-videos/hero-videos.component';
import { Hero, HeroAbility, HeroAbilityTechnicalDetail } from '../hero.model';
import type { HeroesPageComponent } from '../heroes-page.component';

const HERO_DETAIL_SECTIONS = [
  'overview',
  'abilities',
  'build-signals',
  'matchups',
  'stats',
  'strategy',
  'team-ups',
  'videos',
] as const;

type HeroDetailSection = (typeof HERO_DETAIL_SECTIONS)[number];

const DIFFICULTY_PIPS = [1, 2, 3, 4, 5] as const;

interface HeroDetailSource {
  hero: Hero;
  controller: HeroesPageComponent;
}

interface AbilityTab {
  ability: HeroAbility;
  anchor: string;
}

interface AbilityPanel {
  name: string;
  type: string;
  anchor: string;
  html: SafeHtml;
  technicalDetails: (HeroAbilityTechnicalDetail & { className: string; icon: string })[];
}

interface HeroBanner {
  /** Sets the banner's role colour; see `.hero-poster.role-*` in the stylesheet. */
  roleClass: string;
  kicker: string;
  stats: HeroAbilityTechnicalDetail[];
  difficulty: number;
  difficultyLabel: string;
  pips: readonly number[];
}

@Component({
  selector: 'app-hero-details',
  imports: [
    HeroBuildSignalsComponent,
    HeroCommunityCountersComponent,
    HeroCommunityStatsComponent,
    HeroKillFeedComponent,
    HeroPosterBackdropComponent,
    HeroSwitchInsComponent,
    HeroVideosComponent,
    RouterLink,
  ],
  templateUrl: './hero-details.component.html',
  styleUrl: './hero-details.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroDetailsComponent implements OnChanges {
  @Input({ required: true }) hero!: Hero;
  @Input({ required: true }) controller!: HeroesPageComponent;

  readonly selectedSection = signal<HeroDetailSection>('overview');

  private readonly detailSource = signal<HeroDetailSource | null>(null);

  /** Read through a computed so the banner follows the controller's selected kit as well as the inputs. */
  readonly banner = computed<HeroBanner | null>(() => {
    const source = this.detailSource();

    if (!source) {
      return null;
    }

    const { hero, controller } = source;
    const role = controller.displayedRole(hero);
    const archetype = hero.gameplayArchetypes?.find((candidate) => candidate.role === role);

    return {
      roleClass: `role-${role.toLowerCase()}`,
      kicker: archetype ? `${role} · ${archetype.label}` : role,
      stats: controller.officialBaseStats(hero),
      difficulty: hero.difficulty,
      difficultyLabel: `Difficulty ${hero.difficulty} out of 5`,
      pips: DIFFICULTY_PIPS,
    };
  });

  private readonly textFormatter = computed(() => {
    const source = this.detailSource();
    return source ? source.controller.abilityTextFormatter(source.hero) : null;
  });

  readonly overview = computed(() => {
    const source = this.detailSource();
    const formatter = this.textFormatter();

    if (!source || !formatter) {
      return null;
    }

    const { hero, controller } = source;
    return {
      sourceUrl: controller.officialHeroSourceUrl(hero),
      sections: controller.fandomOverviewSections(hero).map((section) => ({
        title: section.title,
        paragraphs: section.paragraphs.map((text) => ({
          text,
          html: formatter.overview(text),
        })),
      })),
    };
  });

  readonly strategy = computed(() => {
    const source = this.detailSource();
    const formatter = this.textFormatter();

    if (!source || !formatter) {
      return null;
    }

    const { hero, controller } = source;
    const guide = controller.strategyGuide(hero);
    return {
      sourceUrl: guide.sourceUrl,
      lead: formatter.ability(controller.displayedPlaystyle(hero)),
      notes: controller.strategyPlaystyleNotes(hero, guide).map((text) => ({
        text,
        html: formatter.overview(text),
      })),
      situations: guide.situations.map((situation) => ({
        label: situation.label,
        html: formatter.overview(situation.description),
      })),
    };
  });

  readonly synergies = computed(() => {
    const source = this.detailSource();
    return source
      ? source.hero.synergies.map((label) => {
          const hero = source.controller.heroByName(label);
          return { label, hero, icon: hero ? '' : source.controller.synergyIcon(label) };
        })
      : [];
  });

  // Keep the kit's tab rows stable when the reader selects an ability or changes sections.
  readonly abilityTabs = computed(() => {
    const source = this.detailSource();

    if (!source) {
      return { passive: [], normal: [], teamUp: [] };
    }

    const { hero, controller } = source;
    const tabs = (abilities: HeroAbility[]): AbilityTab[] =>
      abilities.map((ability) => ({ ability, anchor: controller.abilityAnchorId(hero, ability) }));

    return {
      passive: tabs(controller.passiveAbilities(hero)),
      normal: tabs(controller.normalAbilities(hero)),
      teamUp: tabs(controller.teamUpAbilities(hero)),
    };
  });

  readonly passiveTab = computed(() => this.selectedTab(this.abilityTabs().passive));
  readonly normalTab = computed(() => this.selectedTab(this.abilityTabs().normal));
  readonly teamUpTab = computed(() => this.selectedTab(this.abilityTabs().teamUp));

  // A change in one group's selection does not rebuild the other groups' rich text.
  readonly passiveAbility = computed(() => this.abilityPanel(this.passiveTab()));
  readonly normalAbility = computed(() => this.abilityPanel(this.normalTab()));
  readonly teamUpAbility = computed(() => this.abilityPanel(this.teamUpTab()));

  readonly displayedRole = computed(() => {
    const source = this.detailSource();
    return source ? source.controller.displayedRole(source.hero) : null;
  });

  readonly playstyleGuides = computed(() => {
    const source = this.detailSource();
    return source
      ? source.controller.displayedPlaystyleGuides(source.hero).map((guide) => ({
          ...guide,
          upgradeRead: guide.upgradeNotes.join(' '),
          ultimateRead: guide.ultimateNotes.join(' '),
        }))
      : [];
  });

  readonly ultimateStrategies = computed(() => {
    const source = this.detailSource();
    const formatter = this.textFormatter();

    if (!source || !formatter) {
      return [];
    }

    const { hero, controller } = source;
    return controller.ultimateStrategies(hero).map((ultimate) => ({
      ability: ultimate.ability,
      sourceHtml: formatter.ability(ultimate.sourceDescription),
      strategyHtml: formatter.ability(ultimate.strategy),
    }));
  });

  readonly deadpoolPaths = computed(() => {
    const source = this.detailSource();
    return source
      ? {
          ultimate: source.controller.deadpoolVanguardUltimatePaths(source.hero),
          aggressive: source.controller.deadpoolVanguardAggressivePaths(source.hero),
          upgrades: source.controller.deadpoolUpgradeOrder(source.hero),
          role: source.controller.deadpoolUpgradeRole(source.hero),
        }
      : { ultimate: [], aggressive: [], upgrades: [], role: 'Vanguard' };
  });

  readonly activeUltimatePath = computed(() => {
    const source = this.detailSource();
    return source?.controller.activeDeadpoolUltimatePath(source.hero);
  });

  readonly activeAggressivePath = computed(() => {
    const source = this.detailSource();
    return source?.controller.activeDeadpoolAggressivePath(source.hero);
  });

  private selectedTab(tabs: AbilityTab[]): AbilityTab | undefined {
    const selectedId = this.detailSource()?.controller.selectedAbilityTabId();
    return tabs.find((tab) => tab.anchor === selectedId) ?? tabs[0];
  }

  private abilityPanel(tab: AbilityTab | undefined): AbilityPanel | null {
    const source = this.detailSource();
    const formatter = this.textFormatter();

    if (!source || !formatter || !tab) {
      return null;
    }

    const { controller } = source;
    const { ability, anchor } = tab;
    return {
      name: ability.name,
      type: ability.type,
      anchor,
      html: formatter.ability(ability.description),
      technicalDetails: (ability.technicalDetails ?? []).map((detail) => ({
        ...detail,
        className: 'stat-card stat-' + controller.technicalDetailType(detail.label),
        icon: controller.technicalDetailIcon(detail.label),
      })),
    };
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['hero'] || changes['controller']) {
      this.detailSource.set({ hero: this.hero, controller: this.controller });
    }

    if (changes['hero'] && !changes['hero'].firstChange) {
      this.selectedSection.set('overview');
    }
  }

  selectSection(section: HeroDetailSection): void {
    this.selectedSection.set(section);
  }

  handleSectionTabKeydown(event: KeyboardEvent): void {
    if (!(event.currentTarget instanceof HTMLElement)) {
      return;
    }

    const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const currentIndex = tabs.findIndex((tab) => tab === event.target);

    if (currentIndex < 0 || tabs.length === 0) {
      return;
    }

    let nextIndex: number;

    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (currentIndex + 1) % tabs.length;
        break;
      case 'ArrowLeft':
        nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = tabs.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();

    const nextTab = tabs[nextIndex];
    const nextSection = HERO_DETAIL_SECTIONS.find(
      (section) => section === nextTab.dataset['section'],
    );

    if (nextSection) {
      this.selectSection(nextSection);
      nextTab.focus();
    }
  }
}
