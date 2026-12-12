/**
 * PokéSwap GO — 4,222-Variant Catalog Search & Asset Resolver
 * Indexes window.POKE_VARIANTS from data/variants.js once on startup.
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});

  const rawVariants = Array.isArray(global.POKE_VARIANTS) ? global.POKE_VARIANTS : [];
  const byKey = new Map();
  const normalFileById = new Map();
  const minNormalNameLenByPokedex = new Map();

  // Pass 1: build direct lookup maps & determine base species name length per Pokédex number
  for (let i = 0; i < rawVariants.length; i++) {
    const item = rawVariants[i];
    const idPart = String(item.k || '').split('_')[0];
    item._idx = i;
    item._id = idPart;
    item._pokedexNum = parseInt(item.p, 10) || 0;
    item._search = (item.n + ' ' + item.p + ' #' + item._pokedexNum + ' ' + item.v.replace(/_/g, ' ')).toLowerCase();

    byKey.set(item.k, item);

    if (item.v === 'normal' && item.f && !normalFileById.has(idPart)) {
      normalFileById.set(idPart, item.f);
    }

    if (item.v === 'normal') {
      const prevMin = minNormalNameLenByPokedex.get(item.p);
      if (prevMin === undefined || item.n.length < prevMin) {
        minNormalNameLenByPokedex.set(item.p, item.n.length);
      }
    }
  }

  // Pass 2: tag special forms / costumes (e.g., Pikachu hats, Alola/Galar, Clone)
  const countsByFilter = {
    all: rawVariants.length,
    normal: 0,
    shiny: 0,
    purified: 0,
    shiny_purified: 0,
    dynamax: 0,
    shiny_dynamax: 0,
    gmax: 0,
    gmax_shiny: 0,
    costume_form: 0
  };

  for (let i = 0; i < rawVariants.length; i++) {
    const item = rawVariants[i];
    const minLen = minNormalNameLenByPokedex.get(item.p);
    item._isFormOrCostume =
      (minLen !== undefined && item.n.length > minLen && item.v !== 'gmax' && item.v !== 'gmax_shiny');

    if (item.v === 'normal') {
      if (!item._isFormOrCostume) {
        countsByFilter.normal++;
      }
    } else if (Object.prototype.hasOwnProperty.call(countsByFilter, item.v)) {
      countsByFilter[item.v]++;
    }
    if (item._isFormOrCostume) {
      countsByFilter.costume_form++;
    }
  }

  function getByKey(key) {
    return byKey.get(key) || null;
  }

  function getCardImageInfo(item) {
    if (!item) {
      return {
        src: 'site_and_css_icons/ball_ico.png',
        isFallback: true
      };
    }

    if (item.f) {
      return {
        src: 'all_pokemon_variants/composited_cards/' + encodeURIComponent(item.f),
        isFallback: false
      };
    }

    // Fallback for the 4 shiny costume entries missing composited_card_file
    const fallbackFile = normalFileById.get(item._id);
    if (fallbackFile) {
      return {
        src: 'all_pokemon_variants/composited_cards/' + encodeURIComponent(fallbackFile),
        isFallback: true
      };
    }

    return {
      src: 'site_and_css_icons/ball_ico.png',
      isFallback: true
    };
  }

  function searchVariants(options) {
    const opts = options || {};
    const query = String(opts.query || '').trim().toLowerCase();
    const variantFilter = opts.variantFilter || 'all';
    const sortBy = opts.sortBy === 'name' ? 'name' : 'pokedex';
    const sortDir = opts.sortDir === 'desc' ? 'desc' : 'asc';
    const page = Math.max(1, parseInt(opts.page, 10) || 1);
    const pageSize = Math.max(1, parseInt(opts.pageSize, 10) || PokeSwap.CONFIG.PAGE_SIZE);

    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    const matched = [];

    for (let i = 0; i < rawVariants.length; i++) {
      const item = rawVariants[i];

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

      matched.push(item);
    }

    if (sortBy === 'name') {
      matched.sort(function (a, b) {
        const cmp = a.n.localeCompare(b.n);
        if (cmp !== 0) return sortDir === 'desc' ? -cmp : cmp;
        return a._idx - b._idx;
      });
    } else if (sortDir === 'desc') {
      matched.sort(function (a, b) {
        const pDiff = b._pokedexNum - a._pokedexNum;
        if (pDiff !== 0) return pDiff;
        return a._idx - b._idx;
      });
    }

    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    const items = matched.slice(start, start + pageSize);

    return {
      items: items,
      total: total,
      page: safePage,
      totalPages: totalPages,
      pageSize: pageSize
    };
  }

  PokeSwap.Catalog = {
    getAll: function () {
      return rawVariants;
    },
    getCounts: function () {
      return countsByFilter;
    },
    getByKey: getByKey,
    getCardImageInfo: getCardImageInfo,
    searchVariants: searchVariants
  };
})(window);
