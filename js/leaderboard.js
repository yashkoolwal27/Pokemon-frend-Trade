/**
 * PokéSwap GO — Most Wanted Pokémon Leaderboard
 * Aggregates how many players are asking for (and offering) each Pokémon variant.
 * In Demo Mode, combines seeded community trainer demand with the active user's lists.
 * In Supabase Mode (Part 6), queries the live `most_wanted_leaderboard` RPC.
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const Catalog = PokeSwap.Catalog;
  const Store = PokeSwap.Store;

  // Baseline community demand from demo trainers (verified keys from data/variants.js)
  const DEMO_COMMUNITY_STATS = [
    { k: '2605_1', wants: 48, offers: 6 },   // Rayquaza Shiny
    { k: '511_1', wants: 44, offers: 5 },    // Mewtwo Shiny
    { k: '20720_17', wants: 41, offers: 3 }, // Gigantamax Charizard Gmax Shiny
    { k: '20724_17', wants: 37, offers: 4 }, // Gigantamax Gengar Gmax Shiny
    { k: '11997_1', wants: 34, offers: 7 },  // Zacian(Crowned Sword) Shiny
    { k: '20720_16', wants: 31, offers: 11 }, // Gigantamax Charizard
    { k: '511_3', wants: 29, offers: 2 },    // Mewtwo Shiny Purified
    { k: '4419_1', wants: 27, offers: 8 },   // Lucario Shiny
    { k: '10559_1', wants: 26, offers: 4 },  // Necrozma Shiny
    { k: '11997_9', wants: 24, offers: 3 },  // Zacian(Crowned Sword) Shiny Dynamax
    { k: '20724_16', wants: 23, offers: 9 }, // Gigantamax Gengar
    { k: '21175_17', wants: 22, offers: 3 }, // Gigantamax Lapras Gmax Shiny
    { k: '2597_1', wants: 20, offers: 9 },   // Metagross Shiny
    { k: '11998_1', wants: 19, offers: 6 },  // Zamazenta(Crowned shield) Shiny
    { k: '22068_1', wants: 18, offers: 2 },  // Pikachu Kurta Shiny
    { k: '20737_1', wants: 17, offers: 2 },  // Pikachu Saree Shiny
    { k: '22227_17', wants: 16, offers: 3 }, // Gigantamax Snorlax Gmax Shiny
    { k: '12119_9', wants: 15, offers: 4 },  // Toxtricity(Low Key) Shiny Dynamax
    { k: '510_1', wants: 14, offers: 10 },   // Dragonite Shiny
    { k: '7370_1', wants: 14, offers: 5 },   // Kyurem Shiny
    { k: '2605_0', wants: 13, offers: 14 },  // Rayquaza Normal
    { k: '511_0', wants: 12, offers: 11 },   // Mewtwo Normal
    { k: '2597_8', wants: 12, offers: 12 },  // Metagross Dynamax
    { k: '491_1', wants: 11, offers: 9 },    // Gyarados Shiny
    { k: '1413_1', wants: 11, offers: 5 },   // Ho Oh Shiny
    { k: '510_3', wants: 10, offers: 4 },    // Dragonite Shiny Purified
    { k: '2503_1', wants: 10, offers: 8 },   // Gardevoir Shiny
    { k: '11997_8', wants: 9, offers: 7 },   // Zacian(Crowned Sword) Dynamax
    { k: '21175_16', wants: 9, offers: 8 },  // Gigantamax Lapras
    { k: '22068_0', wants: 8, offers: 6 },   // Pikachu Kurta Normal
    { k: '494_1', wants: 8, offers: 13 },    // Eevee Shiny
    { k: '4419_0', wants: 7, offers: 15 },   // Lucario Normal
    { k: '511_2', wants: 7, offers: 6 },    // Mewtwo Purified
    { k: '2595_8', wants: 6, offers: 11 }    // Beldum Dynamax
  ];

  async function getLeaderboard(options) {
    const opts = options || {};
    const query = String(opts.query || '').trim().toLowerCase();
    const variantFilter = opts.variantFilter || 'all';
    const sortMode = opts.sortMode || 'most_wanted';

    let rows = [];

    if (Store.getMode() === 'supabase' && Store.getSupabaseClient) {
      const client = Store.getSupabaseClient();
      if (client) {
        try {
          const res = await client.rpc('get_most_wanted_leaderboard', { p_limit: 100 });
          if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
            rows = res.data.map(function (r) {
              return {
                k: r.variant_key,
                wants: Number(r.want_count) || 0,
                offers: Number(r.offer_count) || 0
              };
            });
          }
        } catch (e) {
          // Fall back cleanly if RPC is not deployed yet
        }
      }
    }

    if (rows.length === 0) {
      // Combine baseline community counts with user's active local lists (when Part 3 adds them)
      const map = new Map();
      for (let i = 0; i < DEMO_COMMUNITY_STATS.length; i++) {
        const entry = DEMO_COMMUNITY_STATS[i];
        map.set(entry.k, { k: entry.k, wants: entry.wants, offers: entry.offers });
      }

      if (typeof Store.getUserTradeCountsByKey === 'function') {
        const userCounts = Store.getUserTradeCountsByKey();
        userCounts.forEach(function (delta, key) {
          const existing = map.get(key) || { k: key, wants: 0, offers: 0 };
          existing.wants += delta.wants || 0;
          existing.offers += delta.offers || 0;
          map.set(key, existing);
        });
      }

      rows = Array.from(map.values());
    }

    // Attach catalog metadata & filter
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    const enriched = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.wants <= 0) continue;
      const item = Catalog.getByKey(row.k);
      if (!item) continue;

      if (variantFilter === 'costume_form') {
        if (!item._isFormOrCostume) continue;
      } else if (variantFilter === 'normal') {
        if (item.v !== 'normal' || item._isFormOrCostume) continue;
      } else if (variantFilter !== 'all') {
        if (item.v !== variantFilter) continue;
      }

      if (tokens.length > 0) {
        let allMatch = true;
        for (let t = 0; t < tokens.length; t++) {
          if (item._search.indexOf(tokens[t]) === -1) {
            allMatch = false;
            break;
          }
        }
        if (!allMatch) continue;
      }

      enriched.push({
        item: item,
        wants: row.wants,
        offers: row.offers,
        scarcityRatio: row.offers > 0 ? row.wants / row.offers : row.wants
      });
    }

    enriched.sort(function (a, b) {
      if (sortMode === 'least_wanted') {
        return a.wants - b.wants || a.item._pokedexNum - b.item._pokedexNum;
      }
      if (sortMode === 'highest_demand') {
        return b.scarcityRatio - a.scarcityRatio || b.wants - a.wants;
      }
      // Default: most_wanted descending
      return b.wants - a.wants || a.offers - b.offers || a.item._pokedexNum - b.item._pokedexNum;
    });

    return enriched;
  }

  PokeSwap.Leaderboard = {
    getLeaderboard: getLeaderboard
  };
})(window);
