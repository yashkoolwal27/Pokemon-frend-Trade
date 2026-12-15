/**
 * PokéSwap GO — Main UI Controller (Part 1 & Part 2)
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const CONFIG = PokeSwap.CONFIG;
  const Catalog = PokeSwap.Catalog;
  const Store = PokeSwap.Store;
  const Auth = PokeSwap.Auth;
  const Leaderboard = PokeSwap.Leaderboard;
  const Lists = PokeSwap.Lists;
  const Matcher = PokeSwap.Matcher;
  const MatchesUI = PokeSwap.MatchesUI;
  const Chat = PokeSwap.Chat;

  const COLS_STORAGE_KEY = 'pokeswap_catalog_cols_v1';
  const ICON_VIEW_STORAGE_KEY = 'pokeswap_icon_view_v1';

  const state = {
    activeTab: 'catalog',
    query: '',
    variantFilter: 'all',
    sortBy: 'pokedex',
    sortDir: 'asc',
    cols: 'auto',
    iconView: false,
    quickTileKey: null,
    page: 1,
    loadedCount: 0,
    totalMatches: 0,
    hasMore: true,
    isLoadingBatch: false,
    lbQuery: '',
    lbFilter: 'all',
    lbSort: 'most_wanted'
  };

  let searchTimer = null;
  let lbSearchTimer = null;
  let toastTimer = null;
  let sentinelObserver = null;

  function showToast(message, type) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast show toast-' + (type || 'info');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 3400);
  }

  PokeSwap.Toast = showToast;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderFilterChips() {
    renderVariantChips('filter-chips', state.variantFilter, true);
  }

  function renderLeaderboardFilterChips() {
    renderVariantChips('leaderboard-filter-chips', state.lbFilter, false);
  }

  function renderVariantChips(containerId, activeFilter, showTotalCount) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const counts = Catalog.getCounts();
    const filters = [
      { id: 'all', label: 'All', count: counts.all, icon: 'assets/ui/ball_ico.png' },
      { id: 'normal', label: 'Normal', count: counts.normal, icon: '' },
      { id: 'shiny', label: 'Shiny', count: counts.shiny, icon: 'assets/badges/w_shiny.png' },
      { id: 'purified', label: 'Purified', count: counts.purified, icon: 'assets/badges/w_purified.png' },
      { id: 'shiny_purified', label: 'Shiny Purified', count: counts.shiny_purified, icon: 'assets/badges/purified.png' },
      { id: 'dynamax', label: 'Dynamax', count: counts.dynamax, icon: 'assets/badges/w_dmax.png' },
      { id: 'shiny_dynamax', label: 'Shiny Dynamax', count: counts.shiny_dynamax, icon: 'assets/badges/w_dmax.png' },
      { id: 'gmax', label: 'Gigantamax', count: counts.gmax, icon: 'assets/badges/w_gmax.png' },
      { id: 'gmax_shiny', label: 'Gmax Shiny', count: counts.gmax_shiny, icon: 'assets/badges/w_gmax.png' },
      { id: 'costume_form', label: 'Forms & Costumes', count: counts.costume_form, icon: 'assets/badges/w_event.png' }
    ];

    container.innerHTML = filters
      .map(function (f) {
        const active = activeFilter === f.id ? ' active' : '';
        const iconHtml = f.icon
          ? '<img class="chip-icon" src="' + escapeHtml(f.icon) + '" alt="" loading="lazy">'
          : '';
        const countHtml = showTotalCount
          ? '<span class="chip-count">' + f.count.toLocaleString() + '</span>'
          : '';
        return (
          '<button type="button" class="filter-chip' +
          active +
          '" data-filter="' +
          escapeHtml(f.id) +
          '">' +
          iconHtml +
          '<span>' +
          escapeHtml(f.label) +
          '</span>' +
          countHtml +
          '</button>'
        );
      })
      .join('');
  }

  function buildCardHtml(item) {
    const meta = CONFIG.VARIANT_META[item.v] || CONFIG.VARIANT_META.normal;
    const imgInfo = Catalog.getCardImageInfo(item);
    const session = Auth.getSession();
    const uid = session && session.user ? session.user.id : null;
    const inWant = uid ? Store.hasListing(uid, 'want', item.k) : false;
    const inOffer = uid ? Store.hasListing(uid, 'offer', item.k) : false;
    const fallbackOverlay = imgInfo.isFallback
      ? '<img class="fallback-shiny-badge" src="assets/badges/shiny.png" alt="Shiny" title="Shiny sprite fallback">'
      : '';
    const iconHtml = meta.icon
      ? '<img class="badge-icon" src="' + escapeHtml(meta.icon) + '" alt="" loading="lazy">'
      : '';

    return (
      '<article class="poke-card' +
      (inWant ? ' in-want' : '') +
      (inOffer ? ' in-offer' : '') +
      '" data-key="' +
      escapeHtml(item.k) +
      '">' +
      '<div class="poke-card-top">' +
      '<span class="pokedex-num">#' +
      escapeHtml(item.p) +
      '</span>' +
      '<span class="variant-badge ' +
      escapeHtml(meta.badgeClass) +
      '">' +
      iconHtml +
      escapeHtml(meta.label) +
      '</span>' +
      '</div>' +
      '<div class="poke-card-art">' +
      '<img src="' +
      escapeHtml(imgInfo.src) +
      '" alt="' +
      escapeHtml(item.n) +
      '" loading="lazy" onerror="this.onerror=null;this.src=\'assets/ui/ball_ico.png\';">' +
      fallbackOverlay +
      '</div>' +
      '<h3 class="poke-card-name" title="' +
      escapeHtml(item.n) +
      '">' +
      escapeHtml(item.n) +
      '</h3>' +
      '<div class="poke-card-actions">' +
      '<button type="button" class="btn-want' +
      (inWant ? ' is-added' : '') +
      '" data-action="want" data-key="' +
      escapeHtml(item.k) +
      '">' +
      (inWant ? '&#10003; Wanted' : '+ Want') +
      '</button>' +
      '<button type="button" class="btn-offer' +
      (inOffer ? ' is-added' : '') +
      '" data-action="offer" data-key="' +
      escapeHtml(item.k) +
      '">' +
      (inOffer ? '&#10003; Offering' : '+ Offer') +
      '</button>' +
      '</div>' +
      '</article>'
    );
  }

  function syncTradeButtonStates() {
    const session = Auth.getSession();
    const uid = session && session.user ? session.user.id : null;
    document.querySelectorAll('#catalog-grid button[data-action], #leaderboard-list button[data-action]').forEach(function (btn) {
      const action = btn.getAttribute('data-action');
      const key = btn.getAttribute('data-key');
      const active = uid ? Store.hasListing(uid, action, key) : false;
      btn.classList.toggle('is-added', active);
      if (action === 'want') {
        btn.innerHTML = active ? '&#10003; Wanted' : '+ Want';
      } else {
        btn.innerHTML = active ? '&#10003; Offering' : '+ Offer';
      }
    });
    document.querySelectorAll('#catalog-grid .poke-card').forEach(function (card) {
      const key = card.getAttribute('data-key');
      card.classList.toggle('in-want', uid ? Store.hasListing(uid, 'want', key) : false);
      card.classList.toggle('in-offer', uid ? Store.hasListing(uid, 'offer', key) : false);
    });
    if (state.quickTileKey) {
      syncQuickTileButtons();
    }
  }

  function syncQuickTileButtons() {
    if (!state.quickTileKey) return;
    const session = Auth.getSession();
    const uid = session && session.user ? session.user.id : null;
    const inWant = uid ? Store.hasListing(uid, 'want', state.quickTileKey) : false;
    const inOffer = uid ? Store.hasListing(uid, 'offer', state.quickTileKey) : false;
    const wantBtn = document.getElementById('quick-tile-want');
    const offerBtn = document.getElementById('quick-tile-offer');
    if (wantBtn) {
      wantBtn.classList.toggle('is-added', inWant);
      wantBtn.innerHTML = inWant ? '&#10003; Wanted' : '+ Want';
    }
    if (offerBtn) {
      offerBtn.classList.toggle('is-added', inOffer);
      offerBtn.innerHTML = inOffer ? '&#10003; Offering' : '+ Offer';
    }
  }

  function openQuickTileModal(key) {
    const item = Catalog.getByKey(key);
    if (!item) return;
    state.quickTileKey = key;

    const meta = CONFIG.VARIANT_META[item.v] || CONFIG.VARIANT_META.normal;
    const imgInfo = Catalog.getCardImageInfo(item);
    const numEl = document.getElementById('quick-tile-num');
    const badgeEl = document.getElementById('quick-tile-badge');
    const imgEl = document.getElementById('quick-tile-img');
    const nameEl = document.getElementById('quick-tile-name');

    if (numEl) numEl.textContent = '#' + item.p;
    if (badgeEl) {
      badgeEl.className = 'variant-badge ' + meta.badgeClass;
      badgeEl.textContent = meta.label;
    }
    if (imgEl) {
      imgEl.src = imgInfo.src;
      imgEl.alt = item.n;
    }
    if (nameEl) nameEl.textContent = item.n;

    syncQuickTileButtons();

    const modal = document.getElementById('quick-tile-modal');
    if (modal) {
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
    }
  }

  function closeQuickTileModal() {
    state.quickTileKey = null;
    const modal = document.getElementById('quick-tile-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  function updateCatalogStatus() {
    const summaryEl = document.getElementById('catalog-summary');
    const endEl = document.getElementById('catalog-end-text');

    if (summaryEl) {
      summaryEl.textContent =
        'Showing ' +
        state.loadedCount.toLocaleString() +
        ' of ' +
        state.totalMatches.toLocaleString() +
        ' variants';
    }

    if (endEl) {
      if (state.totalMatches === 0) {
        endEl.textContent = '';
      } else if (state.hasMore) {
        endEl.textContent = 'Scroll down to load more Pokémon...';
      } else {
        endEl.textContent = 'Reached the end — all ' + state.totalMatches.toLocaleString() + ' matching variants loaded.';
      }
    }
  }

  function applyIconView(enabled) {
    state.iconView = Boolean(enabled);
    try {
      global.localStorage.setItem(ICON_VIEW_STORAGE_KEY, state.iconView ? '1' : '0');
    } catch (e) {
      // Ignore
    }
    const grid = document.getElementById('catalog-grid');
    if (grid) {
      grid.classList.toggle('icon-only-grid', state.iconView);
    }
    const btn = document.getElementById('catalog-icon-view-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', state.iconView ? 'true' : 'false');
      btn.classList.toggle('is-active-toggle', state.iconView);
      btn.textContent = state.iconView ? 'Icon View: ON' : 'Icon View';
    }
  }

  function applyCatalogViewCols(colsVal) {
    state.cols = colsVal || 'auto';
    try {
      global.localStorage.setItem(COLS_STORAGE_KEY, String(state.cols));
    } catch (e) {
      // Ignore
    }

    const grid = document.getElementById('catalog-grid');
    const mainContainer = document.getElementById('main-container');
    const selectEl = document.getElementById('catalog-cols-select');
    if (selectEl && selectEl.value !== String(state.cols)) {
      selectEl.value = String(state.cols);
    }

    const numCols = parseInt(state.cols, 10);
    if (grid) {
      if (!isNaN(numCols) && numCols >= 6 && numCols <= 20) {
        grid.style.setProperty('--grid-cols', String(numCols));
        const density = numCols >= 14 ? 'ultra' : numCols >= 9 ? 'compact' : 'normal';
        grid.setAttribute('data-density', density);
        grid.classList.add('custom-cols');
      } else {
        grid.style.removeProperty('--grid-cols');
        grid.setAttribute('data-density', 'normal');
        grid.classList.remove('custom-cols');
      }
    }

    if (mainContainer) {
      mainContainer.classList.toggle(
        'wide-grid',
        state.activeTab === 'catalog' && !isNaN(numCols) && numCols >= 10
      );
    }
  }

  function loadNextCatalogBatch() {
    if (state.isLoadingBatch || !state.hasMore || state.activeTab !== 'catalog') return;

    const grid = document.getElementById('catalog-grid');
    if (!grid) return;

    const numCols = parseInt(state.cols, 10);
    const batchSize =
      state.iconView || (!isNaN(numCols) && numCols >= 12)
        ? Math.max(CONFIG.PAGE_SIZE, (isNaN(numCols) ? 10 : numCols) * 8)
        : CONFIG.PAGE_SIZE;

    state.isLoadingBatch = true;
    const result = Catalog.searchVariants({
      query: state.query,
      variantFilter: state.variantFilter,
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      page: state.page,
      pageSize: batchSize
    });

    state.totalMatches = result.total;

    if (state.page === 1 && result.items.length === 0) {
      grid.innerHTML =
        '<div class="empty-state">' +
        '<img src="assets/ui/ball_ico.png" alt="" class="empty-icon">' +
        '<h3>No Pokémon variants matched</h3>' +
        '<p>Try clearing your search or switching the variant filter chip above.</p>' +
        '</div>';
      state.loadedCount = 0;
      state.hasMore = false;
      state.isLoadingBatch = false;
      updateCatalogStatus();
      return;
    }

    if (result.items.length > 0) {
      const html = result.items.map(buildCardHtml).join('');
      grid.insertAdjacentHTML('beforeend', html);
      state.loadedCount += result.items.length;
    }

    state.hasMore = state.page < result.totalPages;
    state.page += 1;
    state.isLoadingBatch = false;

    updateCatalogStatus();

    // If sentinel is already within viewport on large monitors, load another batch seamlessly
    if (state.hasMore) {
      const sentinel = document.getElementById('catalog-sentinel');
      if (sentinel) {
        const rect = sentinel.getBoundingClientRect();
        if (rect.top <= global.innerHeight + 350) {
          global.requestAnimationFrame(loadNextCatalogBatch);
        }
      }
    }
  }

  function renderCatalog() {
    const grid = document.getElementById('catalog-grid');
    if (!grid) return;
    grid.innerHTML = '';
    state.page = 1;
    state.loadedCount = 0;
    state.totalMatches = 0;
    state.hasMore = true;
    state.isLoadingBatch = false;
    loadNextCatalogBatch();
  }

  function renderAuthHeaderAndBanner(session) {
    const headerActions = document.getElementById('header-auth-area');
    const trainerBar = document.getElementById('trainer-status-bar');

    if (headerActions) {
      if (!session) {
        headerActions.innerHTML =
          '<button type="button" class="btn btn-secondary btn-sm" id="header-demo-btn">Demo</button>' +
          '<button type="button" class="btn btn-primary btn-sm" id="header-signin-btn">Sign In</button>';
      } else {
        const profile = session.profile;
        const teamMeta = CONFIG.TEAMS[(profile && profile.team) || 'none'] || CONFIG.TEAMS.none;
        const handleText = profile && profile.username ? '@' + profile.username : 'Finish Setup';
        const modeLabel = session.mode === 'supabase' ? 'Google' : 'Demo';

        headerActions.innerHTML =
          '<button type="button" class="trainer-pill" id="header-profile-btn" title="Edit Trainer Profile & Privacy">' +
          '<img src="' +
          escapeHtml(teamMeta.icon) +
          '" alt="" class="trainer-pill-icon">' +
          '<span class="trainer-pill-handle">' +
          escapeHtml(handleText) +
          '</span>' +
          '<span class="mode-tag">' +
          escapeHtml(modeLabel) +
          '</span>' +
          '</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="header-signout-btn">Sign Out</button>';
      }
    }

    if (trainerBar) {
      if (!session) {
        trainerBar.classList.add('hidden');
      } else {
        trainerBar.classList.remove('hidden');

        const profile = session.profile;
        const priv = session.privateInfo || {};
        const teamMeta = CONFIG.TEAMS[(profile && profile.team) || 'none'] || CONFIG.TEAMS.none;

        const handleEl = document.getElementById('bar-username');
        const teamIconEl = document.getElementById('bar-team-icon');
        const metaEl = document.getElementById('bar-meta');
        const privacyEl = document.getElementById('bar-privacy-pill');

        if (handleEl) {
          handleEl.textContent = profile && profile.username ? '@' + profile.username : 'Setup Required';
        }
        if (teamIconEl) {
          teamIconEl.src = teamMeta.icon;
          teamIconEl.alt = teamMeta.label;
        }
        if (metaEl) {
          if (profile) {
            const parts = [];
            parts.push(profile.region_city ? profile.region_city : 'Global / Any Region');
            parts.push(CONFIG.TRADE_STYLES[profile.trade_style] || 'Flexible');
            parts.push(
              profile.default_match_mode === 'include_oneway'
                ? 'Match Mode: Mutual + 1-Way'
                : 'Match Mode: Mutual Swaps Only'
            );
            metaEl.textContent = parts.join(' • ');
          } else {
            metaEl.textContent = 'Pick a unique trade handle different from your Pokémon GO IGN to continue.';
          }
        }
        if (privacyEl) {
          const hasFc = Boolean(priv.friend_code);
          const hasIgn = Boolean(priv.pogo_ign);
          privacyEl.textContent =
            hasFc || hasIgn
              ? 'Private PoGO Info Saved (Hidden from Public)'
              : 'Add Private PoGO IGN / Friend Code';
        }
      }
    }
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.nav-tab, .mobile-nav-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    document.querySelectorAll('.view-panel').forEach(function (panel) {
      panel.classList.toggle('hidden', panel.id !== 'view-' + tabId);
    });
    const scrollTopBtn = document.getElementById('scroll-top-btn');
    if (scrollTopBtn) {
      scrollTopBtn.classList.toggle('hidden', tabId !== 'catalog' || global.scrollY < 500);
    }
    const mainContainer = document.getElementById('main-container');
    const numCols = parseInt(state.cols, 10);
    if (mainContainer) {
      mainContainer.classList.toggle(
        'wide-grid',
        tabId === 'catalog' && !isNaN(numCols) && numCols >= 10
      );
    }
    if (tabId === 'leaderboard') {
      renderLeaderboard();
    } else if (tabId === 'lists' && Lists) {
      Lists.render();
    } else if (tabId === 'matches' && MatchesUI) {
      MatchesUI.render();
    } else if (tabId === 'chat' && Chat) {
      Chat.render();
    }
  }

  PokeSwap.SwitchTab = switchTab;

  async function renderLeaderboard() {
    const listEl = document.getElementById('leaderboard-list');
    const statsEl = document.getElementById('leaderboard-stats');
    if (!listEl || !Leaderboard) return;

    const rows = await Leaderboard.getLeaderboard({
      query: state.lbQuery,
      variantFilter: state.lbFilter,
      sortMode: state.lbSort
    });

    if (statsEl) {
      const totalRequests = rows.reduce(function (acc, r) {
        return acc + r.wants;
      }, 0);
      const topEntry = rows[0];
      statsEl.innerHTML =
        '<div class="lb-stat-pill"><span>Tracked Variants</span><strong>' +
        rows.length +
        '</strong></div>' +
        '<div class="lb-stat-pill"><span>Total Player Requests</span><strong>' +
        totalRequests.toLocaleString() +
        '</strong></div>' +
        (topEntry
          ? '<div class="lb-stat-pill"><span>#1 Most Wanted</span><strong>' +
            escapeHtml(topEntry.item.n) +
            ' (' +
            topEntry.wants +
            ')</strong></div>'
          : '');
    }

    if (rows.length === 0) {
      listEl.innerHTML =
        '<div class="empty-state">' +
        '<img src="assets/ui/ball_ico.png" alt="" class="empty-icon">' +
        '<h3>No Pokémon matched on the leaderboard</h3>' +
        '<p>Try clearing your filter or switching the variant category above.</p>' +
        '</div>';
      return;
    }

    const maxWants = rows.reduce(function (m, r) {
      return Math.max(m, r.wants);
    }, 1);

    const session = Auth.getSession();
    const uid = session && session.user ? session.user.id : null;

    listEl.innerHTML = rows
      .map(function (entry, index) {
        const rank = index + 1;
        const item = entry.item;
        const meta = CONFIG.VARIANT_META[item.v] || CONFIG.VARIANT_META.normal;
        const imgInfo = Catalog.getCardImageInfo(item);
        const rankClass = rank <= 3 ? ' rank-' + rank : '';
        const pct = Math.max(8, Math.round((entry.wants / maxWants) * 100));
        const inWant = uid ? Store.hasListing(uid, 'want', item.k) : false;
        const inOffer = uid ? Store.hasListing(uid, 'offer', item.k) : false;
        const iconHtml = meta.icon
          ? '<img class="badge-icon" src="' + escapeHtml(meta.icon) + '" alt="" loading="lazy">'
          : '';

        return (
          '<article class="lb-row' +
          rankClass +
          '">' +
          '<div class="lb-rank">#' +
          rank +
          '</div>' +
          '<div class="lb-art">' +
          '<img src="' +
          escapeHtml(imgInfo.src) +
          '" alt="' +
          escapeHtml(item.n) +
          '" loading="lazy" onerror="this.onerror=null;this.src=\'assets/ui/ball_ico.png\';">' +
          '</div>' +
          '<div class="lb-info">' +
          '<div class="lb-title-line">' +
          '<span class="pokedex-num">#' +
          escapeHtml(item.p) +
          '</span>' +
          '<h3>' +
          escapeHtml(item.n) +
          '</h3>' +
          '<span class="variant-badge ' +
          escapeHtml(meta.badgeClass) +
          '">' +
          iconHtml +
          escapeHtml(meta.label) +
          '</span>' +
          '</div>' +
          '<div class="lb-meter-wrap">' +
          '<div class="lb-meter-bar"><div class="lb-meter-fill" style="width:' +
          pct +
          '%"></div></div>' +
          '<div class="lb-counts">' +
          '<strong class="lb-wants-count">' +
          entry.wants +
          ' ' +
          (entry.wants === 1 ? 'player' : 'players') +
          ' asking</strong>' +
          '<span class="lb-offers-count">' +
          entry.offers +
          ' offering</span>' +
          '</div>' +
          '</div>' +
          '</div>' +
          '<div class="lb-actions">' +
          '<button type="button" class="btn-want' +
          (inWant ? ' is-added' : '') +
          '" data-action="want" data-key="' +
          escapeHtml(item.k) +
          '">' +
          (inWant ? '&#10003; Wanted' : '+ Want') +
          '</button>' +
          '<button type="button" class="btn-offer' +
          (inOffer ? ' is-added' : '') +
          '" data-action="offer" data-key="' +
          escapeHtml(item.k) +
          '">' +
          (inOffer ? '&#10003; Offering' : '+ Offer') +
          '</button>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function handleQuickTradeAction(action, key) {
    if (Lists) {
      Lists.handleToggle(action, key);
    }
  }

  function bindGlobalEvents() {
    // Nav tabs (desktop + mobile bottom bar)
    document.querySelectorAll('.nav-tab, .mobile-nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-tab'));
      });
    });

    // Return-to-catalog buttons in upcoming part previews
    document.querySelectorAll('[data-goto-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-goto-tab'));
      });
    });

    const barEdit = document.getElementById('bar-edit-profile-btn');
    if (barEdit) {
      barEdit.addEventListener('click', function () {
        const s = Auth.getSession();
        Auth.openProfileModal(!(s && s.profile));
      });
    }

    // Delegated header auth buttons
    const headerAuth = document.getElementById('header-auth-area');
    if (headerAuth) {
      headerAuth.addEventListener('click', function (e) {
        const target = e.target.closest('button');
        if (!target) return;
        if (target.id === 'header-signin-btn') Auth.openSignInModal();
        else if (target.id === 'header-demo-btn') Auth.quickDemoSignIn();
        else if (target.id === 'header-profile-btn') {
          const s = Auth.getSession();
          Auth.openProfileModal(!(s && s.profile));
        } else if (target.id === 'header-signout-btn') Auth.signOut();
      });
    }

    // Catalog search
    const searchInput = document.getElementById('catalog-search');
    const clearBtn = document.getElementById('catalog-search-clear');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          state.query = searchInput.value;
          state.page = 1;
          renderCatalog();
        }, 140);
      });
    }
    if (clearBtn && searchInput) {
      clearBtn.addEventListener('click', function () {
        searchInput.value = '';
        state.query = '';
        state.page = 1;
        renderCatalog();
        searchInput.focus();
      });
    }

    // Filter chips
    const filterContainer = document.getElementById('filter-chips');
    if (filterContainer) {
      filterContainer.addEventListener('click', function (e) {
        const btn = e.target.closest('.filter-chip');
        if (!btn) return;
        state.variantFilter = btn.getAttribute('data-filter') || 'all';
        renderFilterChips();
        renderCatalog();
      });
    }

    // Icon View toggle
    const iconViewBtn = document.getElementById('catalog-icon-view-btn');
    if (iconViewBtn) {
      iconViewBtn.addEventListener('click', function () {
        applyIconView(!state.iconView);
        if (state.iconView && state.hasMore) {
          loadNextCatalogBatch();
        }
      });
    }

    // Grid columns view selector (6 to 20 per line + Auto)
    const colsSelect = document.getElementById('catalog-cols-select');
    if (colsSelect) {
      colsSelect.addEventListener('change', function () {
        applyCatalogViewCols(colsSelect.value);
        renderCatalog();
      });
    }

    // Ascending / Descending sort controls
    const sortBySelect = document.getElementById('catalog-sort-by');
    const sortDirBtn = document.getElementById('catalog-sort-dir');
    if (sortBySelect) {
      sortBySelect.addEventListener('change', function () {
        state.sortBy = sortBySelect.value === 'name' ? 'name' : 'pokedex';
        renderCatalog();
      });
    }
    if (sortDirBtn) {
      sortDirBtn.addEventListener('click', function () {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        sortDirBtn.setAttribute('data-dir', state.sortDir);
        sortDirBtn.innerHTML = state.sortDir === 'asc' ? '&uarr; Ascending' : '&darr; Descending';
        renderCatalog();
      });
    }

    // Infinite scroll observer + fallback scroll listener
    const sentinel = document.getElementById('catalog-sentinel');
    if (sentinel && 'IntersectionObserver' in global) {
      sentinelObserver = new IntersectionObserver(
        function (entries) {
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) {
              loadNextCatalogBatch();
            }
          }
        },
        { rootMargin: '500px 0px' }
      );
      sentinelObserver.observe(sentinel);
    }

    const scrollTopBtn = document.getElementById('scroll-top-btn');
    global.addEventListener(
      'scroll',
      function () {
        if (scrollTopBtn) {
          scrollTopBtn.classList.toggle('hidden', global.scrollY < 500);
        }
        if (state.hasMore && state.activeTab === 'catalog') {
          const docHeight = document.documentElement.scrollHeight;
          if (global.innerHeight + global.scrollY >= docHeight - 600) {
            loadNextCatalogBatch();
          }
        }
      },
      { passive: true }
    );

    if (scrollTopBtn) {
      scrollTopBtn.addEventListener('click', function () {
        global.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    // Card + Want / + Offer actions (and Icon View tap-to-open modal)
    const grid = document.getElementById('catalog-grid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        const btn = e.target.closest('button[data-action]');
        if (btn) {
          handleQuickTradeAction(btn.getAttribute('data-action'), btn.getAttribute('data-key'));
          return;
        }
        if (state.iconView) {
          const card = e.target.closest('.poke-card[data-key]');
          if (card) {
            openQuickTileModal(card.getAttribute('data-key'));
          }
        }
      });
    }

    const quickClose = document.getElementById('quick-tile-close');
    if (quickClose) quickClose.addEventListener('click', closeQuickTileModal);
    const quickBackdrop = document.getElementById('quick-tile-modal');
    if (quickBackdrop) {
      quickBackdrop.addEventListener('click', function (e) {
        if (e.target === quickBackdrop) closeQuickTileModal();
      });
    }
    const quickWant = document.getElementById('quick-tile-want');
    if (quickWant) {
      quickWant.addEventListener('click', function () {
        if (state.quickTileKey) handleQuickTradeAction('want', state.quickTileKey);
      });
    }
    const quickOffer = document.getElementById('quick-tile-offer');
    if (quickOffer) {
      quickOffer.addEventListener('click', function () {
        if (state.quickTileKey) handleQuickTradeAction('offer', state.quickTileKey);
      });
    }

    // Leaderboard controls & actions
    const lbList = document.getElementById('leaderboard-list');
    if (lbList) {
      lbList.addEventListener('click', function (e) {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        handleQuickTradeAction(btn.getAttribute('data-action'), btn.getAttribute('data-key'));
      });
    }

    const lbSearch = document.getElementById('leaderboard-search');
    const lbClear = document.getElementById('leaderboard-search-clear');
    if (lbSearch) {
      lbSearch.addEventListener('input', function () {
        clearTimeout(lbSearchTimer);
        lbSearchTimer = setTimeout(function () {
          state.lbQuery = lbSearch.value;
          renderLeaderboard();
        }, 140);
      });
    }
    if (lbClear && lbSearch) {
      lbClear.addEventListener('click', function () {
        lbSearch.value = '';
        state.lbQuery = '';
        renderLeaderboard();
        lbSearch.focus();
      });
    }

    const lbSort = document.getElementById('leaderboard-sort');
    if (lbSort) {
      lbSort.addEventListener('change', function () {
        state.lbSort = lbSort.value || 'most_wanted';
        renderLeaderboard();
      });
    }

    const lbChips = document.getElementById('leaderboard-filter-chips');
    if (lbChips) {
      lbChips.addEventListener('click', function (e) {
        const btn = e.target.closest('.filter-chip');
        if (!btn) return;
        state.lbFilter = btn.getAttribute('data-filter') || 'all';
        renderLeaderboardFilterChips();
        renderLeaderboard();
      });
    }

    const loadSampleBtn = document.getElementById('lists-load-sample-btn');
    if (loadSampleBtn) {
      loadSampleBtn.addEventListener('click', async function () {
        const session = Auth.getSession();
        if (!session || !Matcher) return;
        await Matcher.seedSampleUserLists(session);
        showToast('Sample Wanted & Offer Pokémon added!', 'success');
        if (Lists) Lists.render();
        handleListsChanged();
      });
    }
  }

  function handleListsChanged() {
    syncTradeButtonStates();
    renderLeaderboard();
    if (MatchesUI) MatchesUI.render();
  }

  document.addEventListener('DOMContentLoaded', async function () {
    try {
      const savedCols = global.localStorage.getItem(COLS_STORAGE_KEY);
      if (savedCols) state.cols = savedCols;
      const savedIcon = global.localStorage.getItem(ICON_VIEW_STORAGE_KEY);
      if (savedIcon === '1') state.iconView = true;
    } catch (e) {
      // Ignore
    }
    applyCatalogViewCols(state.cols);
    applyIconView(state.iconView);
    renderFilterChips();
    renderLeaderboardFilterChips();
    renderCatalog();
    renderLeaderboard();
    bindGlobalEvents();

    if (Lists) {
      Lists.init(handleListsChanged);
    }

    if (MatchesUI) {
      MatchesUI.init({
        onOpenChat: function (partnerId, partnerName) {
          if (Chat) Chat.openConversationWith(partnerId, partnerName);
        },
        onSeeded: function () {
          if (Lists) Lists.render();
          handleListsChanged();
        }
      });
    }

    if (Chat) {
      Chat.init({
        onListsUpdated: handleListsChanged
      });
    }

    Auth.onChange(async function (session) {
      await Store.loadUserListings(session);
      renderAuthHeaderAndBanner(session);
      if (Lists) Lists.render();
      if (MatchesUI) {
        MatchesUI.resetModeFromProfile();
        MatchesUI.render();
      }
      if (Chat) {
        await Chat.render();
      }
      syncTradeButtonStates();
      renderLeaderboard();
    });
    await Auth.init();
  });
})(window);
