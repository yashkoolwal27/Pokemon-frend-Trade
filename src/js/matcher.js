/**
 * PokéSwap GO — Smart Player-Controlled Matching Engine (Part 4)
 * Compares active Wanted & Offer lists across trainers.
 * Supports Strict 2-Way Mutual swaps and optional 1-Way matches + PoGO filters.
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const Catalog = PokeSwap.Catalog;
  const Store = PokeSwap.Store;

  function itemStub(key, extras) {
    const c = Catalog.getByKey(key);
    return Object.assign(
      {
        variant_key: key,
        pokedex: c ? c.p : '0000',
        variant_type: c ? c.v : 'normal',
        pokemon_name: c ? c.n : key,
        is_registered: null,
        wants_lucky: false,
        has_legacy_move: false,
        note: '',
        is_active: true
      },
      extras || {}
    );
  }

  // 8 seeded demo trainers using verified variant keys from data/variants.js
  const DEMO_TRAINERS = [
    {
      id: 'demo_trainer_kanto_ace',
      username: 'kanto_ace',
      team: 'valor',
      region_city: 'Maharashtra, India',
      trade_style: 'can_fly',
      last_active_label: '2h ago',
      recency_bonus: 25,
      offers: [
        itemStub('125_1', { wants_lucky: true, note: '2018 Blast Burn Charizard!' }),
        itemStub('20720_16', { note: 'Extra Gmax raid catch' }),
        itemStub('511_1', { wants_lucky: true, is_registered: true }),
        itemStub('510_1', { wants_lucky: true, note: '2017 Dragonite' }),
        itemStub('81_0'),
        itemStub('81_1')
      ],
      wants: [
        itemStub('2605_1', { is_registered: true, wants_lucky: true }),
        itemStub('404_1'),
        itemStub('4419_1'),
        itemStub('20724_16'),
        itemStub('494_1')
      ]
    },
    {
      id: 'demo_trainer_mystic_priya',
      username: 'mystic_priya',
      team: 'mystic',
      region_city: 'Delhi, India',
      trade_style: 'cannot_fly',
      last_active_label: '15m ago',
      recency_bonus: 45,
      offers: [
        itemStub('2605_1', { has_legacy_move: true, note: 'Has Dragon Ascent' }),
        itemStub('492_1'),
        itemStub('21175_16'),
        itemStub('2503_1'),
        itemStub('200_1'),
        itemStub('511_0', { is_registered: true })
      ],
      wants: [
        itemStub('125_1', { is_registered: true }),
        itemStub('20720_16'),
        itemStub('511_1', { wants_lucky: true }),
        itemStub('22068_1'),
        itemStub('504_1')
      ]
    },
    {
      id: 'demo_trainer_valor_kenji',
      username: 'valor_kenji',
      team: 'valor',
      region_city: 'Tokyo, Japan',
      trade_style: 'can_fly',
      last_active_label: '1h ago',
      recency_bonus: 35,
      offers: [
        itemStub('11997_1', { note: 'Crowned Sword Shiny' }),
        itemStub('11998_1'),
        itemStub('20724_17', { wants_lucky: true }),
        itemStub('2597_1', { has_legacy_move: true, note: 'Meteor Mash' }),
        itemStub('2595_8')
      ],
      wants: [
        itemStub('20737_1'),
        itemStub('22068_0'),
        itemStub('2605_1', { wants_lucky: true }),
        itemStub('20720_17'),
        itemStub('81_1')
      ]
    },
    {
      id: 'demo_trainer_instinct_leo',
      username: 'instinct_leo',
      team: 'instinct',
      region_city: 'England - London, United Kingdom',
      trade_style: 'flexible',
      last_active_label: '4h ago',
      recency_bonus: 18,
      offers: [
        itemStub('4419_1', { note: 'Hatched spare' }),
        itemStub('491_1', { wants_lucky: true }),
        itemStub('133_1'),
        itemStub('22227_17'),
        itemStub('1413_1')
      ],
      wants: [
        itemStub('511_1', { is_registered: false }),
        itemStub('510_1'),
        itemStub('109_1'),
        itemStub('21175_16'),
        itemStub('2605_0')
      ]
    },
    {
      id: 'demo_trainer_shiny_hunter_dev',
      username: 'shiny_hunter_dev',
      team: 'mystic',
      region_city: 'Karnataka, India',
      trade_style: 'can_fly',
      last_active_label: '30m ago',
      recency_bonus: 40,
      offers: [
        itemStub('404_1'),
        itemStub('10559_1', { note: 'GO Fest spare' }),
        itemStub('7370_1'),
        itemStub('109_1'),
        itemStub('494_1', { note: '3 spares available' })
      ],
      wants: [
        itemStub('11997_1'),
        itemStub('2597_1'),
        itemStub('153_1'),
        itemStub('20720_16'),
        itemStub('200_1')
      ]
    },
    {
      id: 'demo_trainer_gmax_maya',
      username: 'gmax_maya',
      team: 'valor',
      region_city: 'Maharashtra, India',
      trade_style: 'cannot_fly',
      last_active_label: '5m ago',
      recency_bonus: 50,
      offers: [
        itemStub('20720_17', { wants_lucky: true, note: 'Looking for Lucky Trinket swap' }),
        itemStub('20724_16'),
        itemStub('12119_9'),
        itemStub('2597_8'),
        itemStub('504_1')
      ],
      wants: [
        itemStub('21175_17'),
        itemStub('10559_1'),
        itemStub('491_1'),
        itemStub('125_1'),
        itemStub('511_1')
      ]
    },
    {
      id: 'demo_trainer_johto_sam',
      username: 'johto_sam',
      team: 'instinct',
      region_city: 'New York, United States',
      trade_style: 'can_fly',
      last_active_label: '6h ago',
      recency_bonus: 12,
      offers: [
        itemStub('511_1', { has_legacy_move: true, note: 'Psystrike' }),
        itemStub('511_3'),
        itemStub('153_1'),
        itemStub('2605_0'),
        itemStub('510_1')
      ],
      wants: [
        itemStub('1413_1'),
        itemStub('11997_1'),
        itemStub('2503_1'),
        itemStub('200_1'),
        itemStub('4419_1')
      ]
    },
    {
      id: 'demo_trainer_hoenn_tara',
      username: 'hoenn_tara',
      team: 'mystic',
      region_city: 'Central Region, Singapore',
      trade_style: 'flexible',
      last_active_label: '1d ago',
      recency_bonus: 8,
      offers: [
        itemStub('2597_1'),
        itemStub('2503_1'),
        itemStub('2605_1'),
        itemStub('22068_0'),
        itemStub('81_1')
      ],
      wants: [
        itemStub('7370_1'),
        itemStub('133_1'),
        itemStub('20724_16'),
        itemStub('492_1'),
        itemStub('494_1')
      ]
    }
  ];

  // Sample starter lists for 1-click quick test
  const SAMPLE_USER_WANTS = ['2605_1', '511_1', '20724_16', '4419_1'];
  const SAMPLE_USER_OFFERS = ['125_1', '20720_16', '404_1', '494_1'];

  function indexByKey(rows) {
    const map = new Map();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r && r.is_active !== false) {
        map.set(r.variant_key, r);
      }
    }
    return map;
  }

  function computeLocalMatches(session, options) {
    const opts = options || {};
    const mode = opts.mode === 'include_oneway' ? 'include_oneway' : 'mutual_only';
    const regionFilter = String(opts.regionQuery || '').trim().toLowerCase();
    const tradeStyleFilter = opts.tradeStyle || 'all';
    const pokemonFilter = String(opts.pokemonQuery || '').trim().toLowerCase();
    const luckyOnly = Boolean(opts.luckyOnly);

    const bucket = Store.getCachedListings(session.user.id);
    const myWants = bucket.want.filter(function (r) { return r.is_active !== false; });
    const myOffers = bucket.offer.filter(function (r) { return r.is_active !== false; });

    const myWantMap = indexByKey(myWants);
    const myOfferMap = indexByKey(myOffers);
    const userRegion = String((session.profile && session.profile.region_city) || '').trim().toLowerCase();

    let mutualTotalAvailable = 0;
    let oneWayTotalAvailable = 0;
    const matches = [];

    for (let i = 0; i < DEMO_TRAINERS.length; i++) {
      const trainer = DEMO_TRAINERS[i];
      const theirOffersMap = indexByKey(trainer.offers);
      const theirWantsMap = indexByKey(trainer.wants);

      const youReceive = [];
      myWantMap.forEach(function (myWantRow, key) {
        if (theirOffersMap.has(key)) {
          youReceive.push({
            variant_key: key,
            mine: myWantRow,
            theirs: theirOffersMap.get(key)
          });
        }
      });

      const youGive = [];
      myOfferMap.forEach(function (myOfferRow, key) {
        if (theirWantsMap.has(key)) {
          youGive.push({
            variant_key: key,
            mine: myOfferRow,
            theirs: theirWantsMap.get(key)
          });
        }
      });

      if (youReceive.length === 0 && youGive.length === 0) continue;

      const isMutual = youReceive.length > 0 && youGive.length > 0;
      const tier = isMutual ? 'mutual' : youReceive.length > 0 ? 'they_have' : 'they_want';

      if (isMutual) mutualTotalAvailable++;
      else oneWayTotalAvailable++;

      if (mode === 'mutual_only' && !isMutual) continue;

      if (regionFilter && trainer.region_city.toLowerCase().indexOf(regionFilter) === -1) {
        continue;
      }

      if (tradeStyleFilter !== 'all') {
        const normalizedStyle =
          trainer.trade_style === 'local_only'
            ? 'cannot_fly'
            : trainer.trade_style === 'remote_event'
            ? 'can_fly'
            : trainer.trade_style;
        if (normalizedStyle !== tradeStyleFilter) continue;
      }

      if (luckyOnly) {
        const hasLucky = youReceive.concat(youGive).some(function (pair) {
          return (pair.mine && pair.mine.wants_lucky) || (pair.theirs && pair.theirs.wants_lucky);
        });
        if (!hasLucky) continue;
      }

      if (pokemonFilter) {
        const hasPoke = youReceive.concat(youGive).some(function (pair) {
          const item = Catalog.getByKey(pair.variant_key);
          return item && item._search.indexOf(pokemonFilter) !== -1;
        });
        if (!hasPoke) continue;
      }

      const balancedPairs = Math.min(youReceive.length, youGive.length);
      const totalPairs = youReceive.length + youGive.length;
      const regionBonus =
        userRegion && trainer.region_city.toLowerCase().indexOf(userRegion) !== -1 ? 40 : 0;

      const score =
        (isMutual ? 1000 : 0) +
        balancedPairs * 100 +
        totalPairs * 10 +
        regionBonus +
        (trainer.recency_bonus || 0);

      matches.push({
        trainer: trainer,
        tier: tier,
        score: score,
        youReceive: youReceive,
        youGive: youGive,
        sameRegion: regionBonus > 0
      });
    }

    matches.sort(function (a, b) {
      return b.score - a.score;
    });

    return {
      matches: matches,
      myActiveWants: myWants.length,
      myActiveOffers: myOffers.length,
      mutualTotalAvailable: mutualTotalAvailable,
      oneWayTotalAvailable: oneWayTotalAvailable
    };
  }

  async function findMatches(session, options) {
    if (!session || !session.user) {
      return {
        matches: [],
        myActiveWants: 0,
        myActiveOffers: 0,
        mutualTotalAvailable: 0,
        oneWayTotalAvailable: 0
      };
    }

    if (Store.getMode() === 'supabase' && Store.getSupabaseClient) {
      const client = Store.getSupabaseClient();
      if (client) {
        try {
          const opts = options || {};
          const res = await client.rpc('find_trade_matches', {
            p_mode: opts.mode === 'include_oneway' ? 'include_oneway' : 'mutual_only',
            p_region: String(opts.regionQuery || '').trim() || null,
            p_trade_style: opts.tradeStyle && opts.tradeStyle !== 'all' ? opts.tradeStyle : null,
            p_lucky_only: Boolean(opts.luckyOnly)
          });
          if (!res.error && Array.isArray(res.data)) {
            const bucket = Store.getCachedListings(session.user.id);
            const myWants = bucket.want.filter(function (r) { return r.is_active !== false; });
            const myOffers = bucket.offer.filter(function (r) { return r.is_active !== false; });
            const pokemonFilter = String(opts.pokemonQuery || '').trim().toLowerCase();

            const mapped = res.data
              .map(function (row) {
                const youReceive = Array.isArray(row.you_receive) ? row.you_receive : [];
                const youGive = Array.isArray(row.you_give) ? row.you_give : [];
                return {
                  trainer: {
                    id: row.partner_id,
                    username: row.username,
                    team: row.team || 'none',
                    region_city: row.region_city || '',
                    trade_style: row.trade_style || 'flexible',
                    last_active_label: 'Active recently'
                  },
                  tier: row.match_tier || 'mutual',
                  score: Number(row.score) || 0,
                  youReceive: youReceive,
                  youGive: youGive,
                  sameRegion: Boolean(row.same_region)
                };
              })
              .filter(function (m) {
                if (!pokemonFilter) return true;
                return m.youReceive.concat(m.youGive).some(function (pair) {
                  const item = Catalog.getByKey(pair.variant_key);
                  return item && item._search.indexOf(pokemonFilter) !== -1;
                });
              });

            return {
              matches: mapped,
              myActiveWants: myWants.length,
              myActiveOffers: myOffers.length,
              mutualTotalAvailable: mapped.filter(function (m) { return m.tier === 'mutual'; }).length,
              oneWayTotalAvailable: mapped.filter(function (m) { return m.tier !== 'mutual'; }).length
            };
          }
        } catch (e) {
          // Fall back to local matcher if RPC not yet deployed
        }
      }
    }

    return computeLocalMatches(session, options);
  }

  async function seedSampleUserLists(session) {
    if (!session || !session.user) return;
    for (let i = 0; i < SAMPLE_USER_WANTS.length; i++) {
      const k = SAMPLE_USER_WANTS[i];
      if (!Store.hasListing(session.user.id, 'want', k)) {
        const item = Catalog.getByKey(k);
        if (item) await Store.toggleListing(session, 'want', item);
      }
    }
    for (let j = 0; j < SAMPLE_USER_OFFERS.length; j++) {
      const k = SAMPLE_USER_OFFERS[j];
      if (!Store.hasListing(session.user.id, 'offer', k)) {
        const item = Catalog.getByKey(k);
        if (item) await Store.toggleListing(session, 'offer', item);
      }
    }
  }

  function getDemoTrainerById(trainerId) {
    for (let i = 0; i < DEMO_TRAINERS.length; i++) {
      if (DEMO_TRAINERS[i].id === trainerId) return DEMO_TRAINERS[i];
    }
    return null;
  }

  PokeSwap.Matcher = {
    findMatches: findMatches,
    seedSampleUserLists: seedSampleUserLists,
    getDemoTrainerById: getDemoTrainerById
  };
})(window);
