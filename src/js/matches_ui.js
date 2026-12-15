/**
 * PokéSwap GO — Find Matches View Controller (Part 4)
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const CONFIG = PokeSwap.CONFIG;
  const Catalog = PokeSwap.Catalog;
  const Auth = PokeSwap.Auth;
  const Matcher = PokeSwap.Matcher;

  const filterState = {
    mode: null, // initialized from user's profile.default_match_mode
    pokemonQuery: '',
    regionQuery: '',
    tradeStyle: 'all',
    luckyOnly: false
  };

  let filterTimer = null;
  let onOpenChatCb = null;
  let onSeededCb = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getActiveMode(session) {
    if (filterState.mode) return filterState.mode;
    if (session && session.profile && session.profile.default_match_mode === 'include_oneway') {
      return 'include_oneway';
    }
    return 'mutual_only';
  }

  function updateNavMatchesBadge(count) {
    ['nav-matches-badge', 'mobile-matches-badge'].forEach(function (id) {
      const badge = document.getElementById(id);
      if (!badge) return;
      if (count > 0) {
        badge.textContent = String(count);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    });
  }

  function renderSwapPokemonChips(pairs, side) {
    if (!pairs || pairs.length === 0) {
      return (
        '<div class="swap-side-empty">' +
        (side === 'receive'
          ? 'No direct match on your Wanted list yet.'
          : 'No direct match on their Wanted list yet.') +
        '</div>'
      );
    }

    return pairs
      .map(function (pair) {
        const item = Catalog.getByKey(pair.variant_key);
        const name = item ? item.n : pair.variant_key;
        const pokedex = item ? item.p : '0000';
        const vType = item ? item.v : 'normal';
        const meta = CONFIG.VARIANT_META[vType] || CONFIG.VARIANT_META.normal;
        const imgInfo = Catalog.getCardImageInfo(item);

        const tags = [];
        if ((pair.mine && pair.mine.wants_lucky) || (pair.theirs && pair.theirs.wants_lucky)) {
          tags.push('<span class="tag-pill tag-lucky">Lucky</span>');
        }
        if ((pair.mine && pair.mine.has_legacy_move) || (pair.theirs && pair.theirs.has_legacy_move)) {
          tags.push('<span class="tag-pill tag-legacy">Legacy</span>');
        }
        if (pair.mine && pair.mine.is_registered === true) {
          tags.push('<span class="tag-pill tag-reg">Registered</span>');
        } else if (pair.mine && pair.mine.is_registered === false) {
          tags.push('<span class="tag-pill tag-unreg">Unregistered</span>');
        }
        const partnerNote = pair.theirs && pair.theirs.note ? pair.theirs.note : '';

        return (
          '<div class="swap-mini-card">' +
          '<img src="' +
          escapeHtml(imgInfo.src) +
          '" alt="' +
          escapeHtml(name) +
          '" class="swap-mini-img" loading="lazy" onerror="this.onerror=null;this.src=\'assets/ui/ball_ico.png\';">' +
          '<div class="swap-mini-info">' +
          '<div class="swap-mini-name"><span class="pokedex-num">#' +
          escapeHtml(pokedex) +
          '</span> ' +
          escapeHtml(name) +
          '</div>' +
          '<div class="swap-mini-badges">' +
          '<span class="variant-badge ' +
          escapeHtml(meta.badgeClass) +
          '">' +
          escapeHtml(meta.label) +
          '</span>' +
          tags.join('') +
          '</div>' +
          (partnerNote ? '<div class="swap-mini-note">"' + escapeHtml(partnerNote) + '"</div>' : '') +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderMatchCard(match) {
    const t = match.trainer;
    const teamMeta = CONFIG.TEAMS[t.team || 'none'] || CONFIG.TEAMS.none;
    const styleLabel = CONFIG.TRADE_STYLES[t.trade_style] || 'Flexible';
    const isFlyer = t.trade_style === 'can_fly' || t.trade_style === 'remote_event';
    const isNonFlyer = t.trade_style === 'cannot_fly' || t.trade_style === 'local_only';
    const flyBadgeHtml = isFlyer
      ? '<span class="fly-pill fly-pill-yes">Can Fly</span>'
      : isNonFlyer
      ? '<span class="fly-pill fly-pill-no">Cannot Fly</span>'
      : '<span class="fly-pill fly-pill-flex">Flexible</span>';

    let tierBadgeClass = 'tier-mutual';
    let tierLabel = '&#9733; 2-Way Mutual Swap';
    if (match.tier === 'they_have') {
      tierBadgeClass = 'tier-oneway-have';
      tierLabel = '1-Way: Offers Your Want';
    } else if (match.tier === 'they_want') {
      tierBadgeClass = 'tier-oneway-want';
      tierLabel = '1-Way: Wants Your Offer';
    }

    return (
      '<article class="match-card ' +
      tierBadgeClass +
      '">' +
      '<div class="match-card-head">' +
      '<div class="match-trainer-info">' +
      '<img src="' +
      escapeHtml(teamMeta.icon) +
      '" alt="" class="match-team-icon">' +
      '<div>' +
      '<div class="match-trainer-name">' +
      '<strong>@' +
      escapeHtml(t.username) +
      '</strong>' +
      flyBadgeHtml +
      (match.sameRegion ? '<span class="same-region-pill">Same Area</span>' : '') +
      '</div>' +
      '<div class="match-trainer-meta">' +
      escapeHtml(t.region_city || 'Global / Any') +
      ' &bull; ' +
      escapeHtml(styleLabel) +
      ' &bull; ' +
      escapeHtml(t.last_active_label || 'Active') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="match-tier-wrap">' +
      '<span class="match-tier-badge ' +
      tierBadgeClass +
      '">' +
      tierLabel +
      '</span>' +
      '<span class="match-score-pill">Score ' +
      match.score +
      '</span>' +
      '</div>' +
      '</div>' +
      '<div class="match-swap-grid">' +
      '<div class="swap-column swap-col-receive">' +
      '<div class="swap-col-label">You Receive (' +
      match.youReceive.length +
      ')</div>' +
      '<div class="swap-mini-list">' +
      renderSwapPokemonChips(match.youReceive, 'receive') +
      '</div>' +
      '</div>' +
      '<div class="swap-arrow" aria-hidden="true">&#8644;</div>' +
      '<div class="swap-column swap-col-give">' +
      '<div class="swap-col-label">You Give (' +
      match.youGive.length +
      ')</div>' +
      '<div class="swap-mini-list">' +
      renderSwapPokemonChips(match.youGive, 'give') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="match-card-foot">' +
      '<span class="match-privacy-note">PoGO IGN &amp; Friend Code stay private until shared in chat</span>' +
      '<button type="button" class="btn btn-primary btn-sm" data-open-chat="' +
      escapeHtml(t.id) +
      '" data-partner-username="' +
      escapeHtml(t.username) +
      '">Open Trade Chat</button>' +
      '</div>' +
      '</article>'
    );
  }

  async function render() {
    const gate = document.getElementById('matches-auth-gate');
    const workspace = document.getElementById('matches-workspace');
    const gateText = document.getElementById('matches-gate-text');
    const gateBtn = document.getElementById('matches-gate-btn');
    const resultsEl = document.getElementById('matches-results');
    const summaryEl = document.getElementById('matches-summary-pills');

    const session = Auth.getSession();

    if (!session || !session.profile) {
      if (gate) gate.classList.remove('hidden');
      if (workspace) workspace.classList.add('hidden');
      if (gateText && gateBtn) {
        if (!session) {
          gateText.textContent = 'Sign in with Google or Demo Mode and add Wanted & Offer Pokémon to find matches.';
          gateBtn.textContent = 'Sign In / Try Demo Mode';
        } else {
          gateText.textContent = 'Create your unique trade username first to unlock the matching engine.';
          gateBtn.textContent = 'Create Trade Handle';
        }
      }
      updateNavMatchesBadge(0);
      return;
    }

    if (gate) gate.classList.add('hidden');
    if (workspace) workspace.classList.remove('hidden');

    const activeMode = getActiveMode(session);
    document.querySelectorAll('#match-mode-toggle button').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-match-mode') === activeMode);
    });

    const explainEl = document.getElementById('match-mode-explain');
    if (explainEl) {
      if (activeMode === 'include_oneway') {
        explainEl.innerHTML =
          '<strong>Include 1-Way Matches:</strong> Shows 2-way swaps first, plus trainers who <em>either</em> have a Pokémon you want <em>or</em> want a Pokémon you offer so you can negotiate in chat.';
      } else {
        explainEl.innerHTML =
          '<strong>Mutual Swaps Only (2-Way):</strong> Shows only trainers where <em>both</em> of you match — they offer a Pokémon from your Wanted list <strong>and</strong> want one from your Can Offer list.';
      }
    }

    const data = await Matcher.findMatches(session, {
      mode: activeMode,
      pokemonQuery: filterState.pokemonQuery,
      regionQuery: filterState.regionQuery,
      tradeStyle: filterState.tradeStyle,
      luckyOnly: filterState.luckyOnly
    });

    updateNavMatchesBadge(data.matches.length);

    if (summaryEl) {
      summaryEl.innerHTML =
        '<div class="lb-stat-pill"><span>2-Way Mutual</span><strong>' +
        data.mutualTotalAvailable +
        '</strong></div>' +
        '<div class="lb-stat-pill"><span>1-Way Open</span><strong>' +
        data.oneWayTotalAvailable +
        '</strong></div>';
    }

    if (!resultsEl) return;

    if (data.myActiveWants === 0 && data.myActiveOffers === 0) {
      resultsEl.innerHTML =
        '<div class="empty-state">' +
        '<img src="assets/badges/w_legendary.png" alt="" class="empty-icon">' +
        '<h3>Your Wanted &amp; Can Offer lists are empty</h3>' +
        '<p>Add Pokémon you want and Pokémon you can offer, or load sample lists to test matching right away.</p>' +
        '<div class="empty-actions">' +
        '<button type="button" class="btn btn-primary" id="matches-seed-sample-btn">Load Sample Lists (Quick Test)</button>' +
        '<button type="button" class="btn btn-secondary" data-goto-tab="catalog">Browse Catalog</button>' +
        '</div>' +
        '</div>';
      return;
    }

    if (data.matches.length === 0) {
      const hint =
        activeMode === 'mutual_only' && data.oneWayTotalAvailable > 0
          ? 'No strict 2-way swaps matched yet, but <strong>' +
            data.oneWayTotalAvailable +
            ' trainer' +
            (data.oneWayTotalAvailable === 1 ? '' : 's') +
            '</strong> have a 1-way match! Try switching to <strong>Include 1-Way Matches</strong> above.'
          : 'No trainers matched your current filters. Try clearing filters, adding more Pokémon, or loading sample lists.';

      const switchBtnHtml =
        activeMode === 'mutual_only' && data.oneWayTotalAvailable > 0
          ? '<button type="button" class="btn btn-primary" id="matches-switch-oneway-btn">Show ' +
            data.oneWayTotalAvailable +
            ' 1-Way Match' +
            (data.oneWayTotalAvailable === 1 ? '' : 'es') +
            '</button>'
          : '<button type="button" class="btn btn-secondary" id="matches-seed-sample-btn">Add Sample Trade Lists</button>';

      resultsEl.innerHTML =
        '<div class="empty-state">' +
        '<img src="assets/ui/ball_ico.png" alt="" class="empty-icon">' +
        '<h3>No matches found for current settings</h3>' +
        '<p>' +
        hint +
        '</p>' +
        '<div class="empty-actions">' +
        switchBtnHtml +
        '<button type="button" class="btn btn-ghost" data-goto-tab="lists">Edit My Lists</button>' +
        '</div>' +
        '</div>';
      return;
    }

    resultsEl.innerHTML = data.matches.map(renderMatchCard).join('');
  }

  function bindEvents() {
    const gateBtn = document.getElementById('matches-gate-btn');
    if (gateBtn) {
      gateBtn.addEventListener('click', function () {
        const session = Auth.getSession();
        if (!session) Auth.openSignInModal();
        else Auth.openProfileModal(true);
      });
    }

    const modeToggle = document.getElementById('match-mode-toggle');
    if (modeToggle) {
      modeToggle.addEventListener('click', function (e) {
        const btn = e.target.closest('button[data-match-mode]');
        if (!btn) return;
        filterState.mode = btn.getAttribute('data-match-mode');
        render();
      });
    }

    const pokeInput = document.getElementById('match-pokemon-filter');
    const regInput = document.getElementById('match-region-filter');
    const styleSelect = document.getElementById('match-style-filter');
    const luckyInput = document.getElementById('match-lucky-filter');
    const resetBtn = document.getElementById('match-reset-filters');

    if (pokeInput) {
      pokeInput.addEventListener('input', function () {
        clearTimeout(filterTimer);
        filterTimer = setTimeout(function () {
          filterState.pokemonQuery = pokeInput.value;
          render();
        }, 140);
      });
    }

    if (regInput) {
      regInput.addEventListener('input', function () {
        clearTimeout(filterTimer);
        filterTimer = setTimeout(function () {
          filterState.regionQuery = regInput.value;
          render();
        }, 140);
      });
    }

    if (styleSelect) {
      styleSelect.addEventListener('change', function () {
        filterState.tradeStyle = styleSelect.value || 'all';
        render();
      });
    }

    if (luckyInput) {
      luckyInput.addEventListener('change', function () {
        filterState.luckyOnly = Boolean(luckyInput.checked);
        render();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        filterState.pokemonQuery = '';
        filterState.regionQuery = '';
        filterState.tradeStyle = 'all';
        filterState.luckyOnly = false;
        if (pokeInput) pokeInput.value = '';
        if (regInput) regInput.value = '';
        if (styleSelect) styleSelect.value = 'all';
        if (luckyInput) luckyInput.checked = false;
        render();
      });
    }

    const resultsEl = document.getElementById('matches-results');
    if (resultsEl) {
      resultsEl.addEventListener('click', async function (e) {
        const seedBtn = e.target.closest('#matches-seed-sample-btn');
        if (seedBtn) {
          const session = Auth.getSession();
          if (!session) return;
          await Matcher.seedSampleUserLists(session);
          if (PokeSwap.Toast) PokeSwap.Toast('Sample Wanted & Offer Pokémon added!', 'success');
          if (typeof onSeededCb === 'function') onSeededCb();
          render();
          return;
        }

        const oneWayBtn = e.target.closest('#matches-switch-oneway-btn');
        if (oneWayBtn) {
          filterState.mode = 'include_oneway';
          render();
          return;
        }

        const gotoBtn = e.target.closest('[data-goto-tab]');
        if (gotoBtn && typeof PokeSwap.SwitchTab === 'function') {
          PokeSwap.SwitchTab(gotoBtn.getAttribute('data-goto-tab'));
          return;
        }

        const chatBtn = e.target.closest('button[data-open-chat]');
        if (chatBtn) {
          const partnerId = chatBtn.getAttribute('data-open-chat');
          const partnerName = chatBtn.getAttribute('data-partner-username');
          if (typeof onOpenChatCb === 'function') {
            onOpenChatCb(partnerId, partnerName);
          } else if (PokeSwap.Toast) {
            PokeSwap.Toast('Ready for Part 5: Opening Trade Chat with @' + partnerName + '!', 'info');
          }
        }
      });
    }
  }

  function resetModeFromProfile() {
    filterState.mode = null;
  }

  function init(handlers) {
    const h = handlers || {};
    onOpenChatCb = h.onOpenChat || null;
    onSeededCb = h.onSeeded || null;
    bindEvents();
  }

  PokeSwap.MatchesUI = {
    init: init,
    render: render,
    resetModeFromProfile: resetModeFromProfile
  };
})(window);
