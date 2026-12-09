import { fakeSupabaseClient } from '../../supabase/fake-supabase-client';
import { syncHomeNews } from './home-news-sync';

/** A read that never answers until its signal gives up, like a site that has stopped responding. */
function hangingFetch(): typeof fetch {
  return ((_url: string, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    })) as unknown as typeof fetch;
}

describe('syncHomeNews', () => {
  function newsCard(title: string, date: string, path: string): string {
    return `<a href="/${path}"><div class="title">${title}</div><div class="date">${date}</div></a>`;
  }

  it('selects the newest season, patch and balance posts ahead of an older promotional carousel', async () => {
    const html = `<div class="newsCms">
      ${newsCard('Promotional collection', '2026/11/04', 'promotion')}
      ${newsCard('Version 20261105 Patch Notes', '2026/11/04', 'old-patch')}
      ${newsCard('Season 10: Old story', '2026/10/09', 'old-season')}
      ${newsCard('Version 20261009 Balance Post', '2026/10/08', 'old-balance')}
      ${newsCard('Season 11: Doomsday // Dev Vision', '2026/11/12', 'new-season')}
      ${newsCard('Version 20261113 Patch Notes - Season 11 Arrives', '2026/11/11', 'new-patch')}
      ${newsCard('Version 20261113 Balance Post', '2026/11/10', 'new-balance')}
      <div class="news-tab">`;
    const fetchSpy = spyOn(globalThis, 'fetch').and.callFake(async (input) => {
      const url = String(input);
      return new Response(url.endsWith('index.html') ? html
        : url.endsWith('new-patch') ? '<h3>New Event: Season launch</h3><p>Event missions unlock rewards during the event.</p>'
        : '<div class="video_ctn" data-movieurl="/season11.mp4" data-name="Season 11 update">');
    });
    const { client } = fakeSupabaseClient(() => ({ data: { id: 7 } }));

    const result = await syncHomeNews(client);

    expect(result.seasonUpdates.map((item) => item.title)).toEqual([
      'Season 11: Doomsday // Dev Vision',
      'Version 20261113 Patch Notes - Season 11 Arrives',
      'Version 20261113 Balance Post',
    ]);
    expect(result.latestNews[0].videoUrl).toBe('https://www.marvelrivals.com/season11.mp4');
    expect(result.latestNews[1].description).toContain('Season launch');
    expect(result.latestTuning?.sourceUrl).toBe('https://www.marvelrivals.com/new-balance');
    expect(result.battlePass.currentSeason).toBe('Season 11');
    expect(fetchSpy.calls.allArgs().map(([url]) => String(url))).toEqual([
      'https://www.marvelrivals.com/index.html',
      'https://www.marvelrivals.com/new-patch',
      'https://www.marvelrivals.com/gameupdate/index.html',
      'https://www.marvelrivals.com/old-patch',
      'https://www.marvelrivals.com/new-season',
    ]);
  });

  it('prefers the newest dated duplicate and leaves invalid or missing dates in stable order after dated news', async () => {
    const html = `<div class="newsCms">
      ${newsCard('Repeated announcement', '', 'undated-copy')}
      ${newsCard('Invalid month', '2026/13/01', 'invalid-month')}
      ${newsCard('Undated first', '', 'undated-first')}
      ${newsCard('Invalid calendar date', '2026/02/31', 'invalid')}
      ${newsCard('Repeated announcement', '2026/11/01', 'older-copy')}
      ${newsCard('Repeated announcement', '2026/11/12', 'newest-copy')}
      ${newsCard('Same-day announcement', '2026/11/12', 'same-day')}
      <div class="news-tab">`;
    spyOn(globalThis, 'fetch').and.callFake(async () => new Response(html));
    const { client } = fakeSupabaseClient(() => ({ data: { id: 7 } }));

    const result = await syncHomeNews(client);

    expect(result.latestNews.map((item) => item.sourceUrl)).toEqual([
      'https://www.marvelrivals.com/newest-copy',
      'https://www.marvelrivals.com/same-day',
      'https://www.marvelrivals.com/invalid-month',
      'https://www.marvelrivals.com/undated-first',
    ]);
    expect(result.seasonUpdates[2].date).toBe('2026/13/01');
  });

  function releasePatch(date: string, season: string): string {
    return newsCard(`Version ${date} Patch Notes - Season ${season} Arrives`, '', date);
  }

  const defaultReleaseRoster = [
    { id: 'nightcrawler', name: 'Nightcrawler', imageUrl: '/images/heroes/nightcrawler.png' },
    { id: 'the-hood', name: 'The Hood', imageUrl: '/images/heroes/the-hood.png' },
  ];

  function releaseRun(
    html: string,
    patches: Record<string, string>,
    previous?: object,
    roster = defaultReleaseRoster,
  ) {
    spyOn(globalThis, 'fetch').and.callFake(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/index.html') return new Response(html);
      if (url.pathname === '/gameupdate/index.html') {
        return new Response(Object.keys(patches).map((date) => {
          const season = date === '20261113' ? ' - Season 11 Arrives' : '';
          return `<a class="list-item" href="/${date}"><h2>Version ${date} Patch Notes${season}</h2></a>`;
        }).join(''));
      }
      return new Response(patches[url.pathname.slice(1)] ?? '');
    });
    return fakeSupabaseClient((call) => {
      if (call.table === 'hero_content') {
        return { data: roster.map((hero) => ({ ...hero, raw_json: hero })) };
      }
      if (call.table === 'home_content_blocks' && call.steps.some(([method, args]) =>
        method === 'eq' && args[1] === 'seasonGlance')) {
        return { data: { payload: previous && { latestHero: previous } } };
      }
      return { data: { id: 7 } };
    });
  }

  const nightcrawlerRelease = {
    name: 'Nightcrawler',
    imageUrl: '/images/heroes/nightcrawler.png',
    debutSeason: 'Season 11',
    releasedOn: '2026-11-13',
    sourceUrl: 'https://www.marvelrivals.com/20261113',
  };

  it('backfills Nightcrawler from launch notes after later event patches and ignores the carousel', async () => {
    const { client, calls } = releaseRun(`<div class="newsCms">
      ${newsCard('Version 20261203 Patch Notes', '2026/12/02', '20261203')}
      <div class="news-tab"><div class="heroNewsList"><a data-name="Gorr"></a></div>`, {
      '20261203': '<h2>All-New Content</h2><h3>New Event: Nightcrawler</h3>',
      '20261113': '<h2>All-New Content</h2><p>New Hero: Nightcrawler<br />BAMF!</p>',
    });
    await syncHomeNews(client, { now: () => new Date('2026-12-06T15:00:00Z') });
    const written = calls.find((call) => call.table === 'home_content_blocks' &&
      call.steps.some(([method]) => method === 'upsert'))?.steps[0]?.[1][0];
    expect(written).toEqual(jasmine.arrayContaining([
      jasmine.objectContaining({
        content_key: 'seasonGlance',
        payload: jasmine.objectContaining({
          latestHero: jasmine.objectContaining({ ...nightcrawlerRelease, detail: 'Debuted in Season 11' }),
        }),
      }),
    ]));
  });

  it('picks a midseason hero from the launch section once maintenance is due to finish', async () => {
    const { client } = releaseRun(`<div class="newsCms">
      ${releasePatch('20260807', '9.5')}<div class="news-tab">`, {
      '20260807': '<p>This update begins on August 7th, 2026, at 09:00:00 (UTC), with estimated maintenance lasting 2 hours.</p>' +
        '<h2>All-New Content</h2><h3>New Hero</h3><p>Dark magic meets street hustle: The Hood enters Marvel Rivals!!</p>',
    });
    expect((await syncHomeNews(client, { now: () => new Date('2026-08-07T10:59:59Z') })).battlePass.latestHero)
      .toBeUndefined();
    expect((await syncHomeNews(client, { now: () => new Date('2026-08-07T11:00:00Z') })).battlePass.latestHero)
      .toBe('The Hood');
  });

  describe('Season 11.5 heroic-villain announcement', () => {
    const dracula = { id: 'dracula', name: 'Dracula', imageUrl: '/images/heroes/dracula.png' };
    const roster = [...defaultReleaseRoster, dracula];
    const news = `<div class="newsCms">${releasePatch('20261211', '11.5')}<div class="news-tab">`;
    const maintenance = '<p>This update begins on December 11th, 2026, at 09:00:00 (UTC), with estimated maintenance lasting 2 hours.</p>';
    const announcement = '<h3>New Heroic Villain</h3><p>Dracula joins Marvel Rivals!</p>';
    const otherMentions = '<h3>New Stories</h3><p>Read Dracula lore.</p>' +
      '<h3>New In Store</h3><p>Dracula costumes are available.</p>';
    const beforeRelease = () => new Date('2026-12-11T10:59:59Z');
    const atRelease = () => new Date('2026-12-11T11:00:00Z');

    it('keeps Nightcrawler before the release and saves Dracula’s debut and portrait after it', async () => {
      const { client, calls } = releaseRun(news, {
        '20261211': maintenance + announcement + otherMentions,
      }, nightcrawlerRelease, roster);

      expect((await syncHomeNews(client, { now: beforeRelease })).battlePass.latestHero)
        .toBe('Nightcrawler');

      const result = await syncHomeNews(client, { now: atRelease });
      expect(result.battlePass.latestHero).toBe('Dracula');
      expect(result.battlePass.latestHeroImageUrl).toBe(dracula.imageUrl);
      expect(result.heroReleaseNotice).toBeUndefined();

      const saved = calls.filter((call) => call.table === 'home_content_blocks' &&
        call.steps.some(([method]) => method === 'upsert')).at(-1)?.steps[0]?.[1][0];
      expect(saved).toEqual(jasmine.arrayContaining([
        jasmine.objectContaining({
          content_key: 'seasonGlance',
          payload: jasmine.objectContaining({
            latestHero: jasmine.objectContaining({
              name: 'Dracula',
              detail: 'Debuted in Season 11.5',
              imageUrl: dracula.imageUrl,
            }),
          }),
        }),
      ]));
    });

    [
      { name: 'missing roster entry', roster: defaultReleaseRoster },
      { name: 'placeholder portrait', roster: [...defaultReleaseRoster, {
        ...dracula, imageUrl: '/images/heroes/default-hero.png',
      }] },
    ].forEach(({ name, roster: unverifiedRoster }) => {
      it('keeps Nightcrawler and reports a ' + name, async () => {
        const { client } = releaseRun(news, {
          '20261211': maintenance + announcement + otherMentions,
        }, nightcrawlerRelease, unverifiedRoster);

        const result = await syncHomeNews(client, { now: atRelease });
        expect(result.battlePass.latestHero).toBe('Nightcrawler');
        expect(result.heroReleaseNotice).toMatch(/could not verify the new hero/i);
      });
    });

    it('ignores lore and cosmetic mentions without a release announcement', async () => {
      const { client, calls } = releaseRun(news, {
        '20261211': maintenance + otherMentions,
      }, nightcrawlerRelease, roster);

      const result = await syncHomeNews(client, { now: atRelease });
      expect(result.battlePass.latestHero).toBe('Nightcrawler');
      expect(result.heroReleaseNotice).toBeUndefined();
      expect(calls.some((call) => call.table === 'hero_content')).toBeFalse();
    });
  });

  [
    'The update begins on June 12th, 2026, at 09:00:00 (UTC), with estimated maintenance lasting 2 hours.',
    'We will take the servers offline for maintenance starting on June 12, 2026, at 09:00:00 (UTC). Maintenance should last for approximately 2 hours.',
  ].forEach((schedule) => {
    it('uses the announced maintenance window when the patch says ' + schedule, async () => {
      const { client } = releaseRun(`<div class="newsCms">
        ${releasePatch('20260612', '8.5')}<div class="news-tab">`, {
        '20260612': `<p>${schedule}</p><h2>All-New Content</h2><h3>New Hero: The Hood</h3>`,
      });
      expect((await syncHomeNews(client, { now: () => new Date('2026-06-12T10:59:59Z') })).battlePass.latestHero)
        .toBeUndefined();
      expect((await syncHomeNews(client, { now: () => new Date('2026-06-12T11:00:00Z') })).battlePass.latestHero)
        .toBe('The Hood');
    });
  });

  it('retains the last debut through a half-season without a new hero and ignores future releases', async () => {
    const { client, calls } = releaseRun(`<div class="newsCms">
      ${releasePatch('20261211', '11.5')}
      ${releasePatch('20270108', '12')}<div class="news-tab">`, {
      '20261211': '<h2>All-New Content</h2><p>New Map: Manhattan</p>',
      '20270108': '<h2>All-New Content</h2><p>New Hero: The Hood<br />Welcome!</p>',
    }, nightcrawlerRelease);

    const result = await syncHomeNews(client, { now: () => new Date('2026-12-12T03:00:00Z') });

    expect(result.battlePass.latestHero).toBe('Nightcrawler');
    expect(result.heroReleaseNotice).toBeUndefined();
    const written = calls.find((call) => call.table === 'home_content_blocks' &&
      call.steps.some(([method]) => method === 'upsert'))?.steps[0]?.[1][0];
    expect(written).toEqual(jasmine.arrayContaining([
      jasmine.objectContaining({
        content_key: 'seasonGlance',
        payload: jasmine.objectContaining({
          latestHero: jasmine.objectContaining({ ...nightcrawlerRelease, detail: 'Debuted in Season 11' }),
        }),
      }),
    ]));
  });

  it('keeps the last verified hero and reports a released candidate missing from the roster', async () => {
    const { client, calls } = releaseRun(`<div class="newsCms">
      ${releasePatch('20261211', '11.5')}<div class="news-tab">`, {
      '20261211': '<h2>All-New Content</h2><p>New Hero: Unlisted Hero<br />Welcome!</p>',
    }, nightcrawlerRelease);
    expect((await syncHomeNews(client, { now: () => new Date('2026-12-12T03:00:00Z') })).battlePass.latestHero)
      .toBe('Nightcrawler');
    expect(calls.find((call) => call.table === 'sync_runs' && call.steps[0]?.[0] === 'update')?.steps[0]?.[1][0])
      .toEqual(jasmine.objectContaining({ message: jasmine.stringMatching(/could not verify.*Unlisted Hero/i) }));
  });

  it('fails the run when the official site does not answer in time, and saves nothing', async () => {
    spyOn(globalThis, 'fetch').and.callFake(hangingFetch());
    const { client, calls } = fakeSupabaseClient(() => ({ data: { id: 7 } }));

    await expectAsync(syncHomeNews(client, { fetchTimeoutMs: 20 })).toBeRejectedWithError(
      'Reading the official site took longer than 0.02 seconds; the earlier news is kept',
    );

    expect(calls.map((call) => call.table)).toEqual(['sync_runs', 'sync_runs']);

    const update = calls[1].steps.find(([method]) => method === 'update')![1][0] as Record<string, unknown>;
    expect(update['status']).toBe('error');
    expect(update['message']).toContain('took longer than');
  });

  it('marks the run as the administrator\'s only when asked', async () => {
    spyOn(globalThis, 'fetch').and.callFake(hangingFetch());
    const rowsOf = async (options: { byAdmin?: boolean }): Promise<Record<string, unknown>> => {
      const { client, calls } = fakeSupabaseClient(() => ({ data: { id: 7 } }));

      await syncHomeNews(client, { fetchTimeoutMs: 5, ...options }).catch(() => undefined);

      return calls[0].steps.find(([method]) => method === 'insert')![1][0] as Record<string, unknown>;
    };

    expect((await rowsOf({ byAdmin: true }))['by_admin']).toBeTrue();
    expect('by_admin' in (await rowsOf({}))).toBeFalse();
  });

  it('fails the run, and saves nothing, when the site answers with a page that holds no news card', async () => {
    spyOn(globalThis, 'fetch').and.resolveTo(new Response('<html><body>Just a moment...</body></html>', { status: 200 }));
    const { client, calls } = fakeSupabaseClient(() => ({ data: { id: 7 } }));

    await expectAsync(syncHomeNews(client)).toBeRejectedWithError(
      'The official site answered with no news cards; the earlier news is kept',
    );

    expect(calls.map((call) => call.table)).toEqual(['sync_runs', 'sync_runs']);
    expect(calls[1].steps.find(([method]) => method === 'update')![1][0]).toEqual(
      jasmine.objectContaining({ status: 'error', message: jasmine.stringMatching(/no news cards/) }),
    );
  });

  it('keeps a failure that is not a timeout as it was', async () => {
    spyOn(globalThis, 'fetch').and.resolveTo(new Response('nope', { status: 503, statusText: 'Unavailable' }));
    const { client } = fakeSupabaseClient(() => ({ data: { id: 7 } }));

    await expectAsync(syncHomeNews(client)).toBeRejectedWithError(
      /Fetch failed for https:\/\/www\.marvelrivals\.com\/index\.html: HTTP 503/,
    );
  });
});
