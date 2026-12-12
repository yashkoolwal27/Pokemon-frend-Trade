/**
 * PokéSwap GO — My Trade Lists View & Optional PoGO Metadata Modal (Part 3)
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const CONFIG = PokeSwap.CONFIG;
  const Catalog = PokeSwap.Catalog;
  const Store = PokeSwap.Store;
  const Auth = PokeSwap.Auth;

  let quickQuery = '';
  let quickTimer = null;
  let editingTarget = null; // { listType, variantKey }
  let onListsChangedCb = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function notifyChange() {
    if (typeof onListsChangedCb === 'function') {
      onListsChangedCb();
    }
  }

  function renderQuickAddResults() {
    const resultsEl = document.getElementById('lists-quick-results');
    if (!resultsEl) return;

    const q = quickQuery.trim();
    if (!q) {
      resultsEl.innerHTML = '';
      resultsEl.classList.add('hidden');
      return;
    }

    const session = Auth.getSession();
    const uid = session && session.user ? session.user.id : null;
    const found = Catalog.searchVariants({ query: q, variantFilter: 'all', page: 1, pageSize: 8 });

    resultsEl.classList.remove('hidden');

    if (found.items.length === 0) {
      resultsEl.innerHTML = '<div class="quick-empty">No Pokémon matched "' + escapeHtml(q) + '".</div>';
      return;
    }

    resultsEl.innerHTML = found.items
      .map(function (item) {
        const meta = CONFIG.VARIANT_META[item.v] || CONFIG.VARIANT_META.normal;
        const imgInfo = Catalog.getCardImageInfo(item);
        const inWant = uid ? Store.hasListing(uid, 'want', item.k) : false;
        const inOffer = uid ? Store.hasListing(uid, 'offer', item.k) : false;

        return (
          '<div class="quick-add-row">' +
          '<img src="' +
          escapeHtml(imgInfo.src) +
          '" alt="" class="quick-add-img" onerror="this.onerror=null;this.src=\'assets/ui/ball_ico.png\';">' +
          '<div class="quick-add-info">' +
          '<div class="quick-add-title">' +
          '<span class="pokedex-num">#' +
          escapeHtml(item.p) +
          '</span> ' +
          '<strong>' +
          escapeHtml(item.n) +
          '</strong>' +
          '</div>' +
          '<span class="variant-badge ' +
          escapeHtml(meta.badgeClass) +
          '">' +
          escapeHtml(meta.label) +
          '</span>' +
          '</div>' +
          '<div class="quick-add-btns">' +
          '<button type="button" class="btn-want' +
          (inWant ? ' is-added' : '') +
          '" data-quick-action="want" data-key="' +
          escapeHtml(item.k) +
          '">' +
          (inWant ? '&#10003; Wanted' : '+ Want') +
          '</button>' +
          '<button type="button" class="btn-offer' +
          (inOffer ? ' is-added' : '') +
          '" data-quick-action="offer" data-key="' +
          escapeHtml(item.k) +
          '">' +
          (inOffer ? '&#10003; Offering' : '+ Offer') +
          '</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderListingColumn(containerId, rows, listType) {
    const el = document.getElementById(containerId);
    if (!el) return;

    if (!rows || rows.length === 0) {
      el.innerHTML =
        '<div class="list-empty">' +
        '<p>No Pokémon in your <strong>' +
        (listType === 'want' ? 'Wanted' : 'Can Offer') +
        '</strong> list yet.</p>' +
        '<span>Use the search bar above or click <code>' +
        (listType === 'want' ? '+ Want' : '+ Offer') +
        '</code> on any card in Catalog or Most Wanted.</span>' +
        '</div>';
      return;
    }

    el.innerHTML = rows
      .map(function (row) {
        const item = Catalog.getByKey(row.variant_key) || {
          k: row.variant_key,
          p: row.pokedex,
          v: row.variant_type,
          n: row.pokemon_name,
          f: ''
        };
        const meta = CONFIG.VARIANT_META[item.v] || CONFIG.VARIANT_META.normal;
        const imgInfo = Catalog.getCardImageInfo(item);
        const pausedClass = row.is_active === false ? ' is-paused' : '';

        const pills = [];
        if (row.is_active === false) {
          pills.push('<span class="tag-pill tag-paused">Paused</span>');
        }
        if (row.is_registered === true) {
          pills.push('<span class="tag-pill tag-reg">Registered</span>');
        } else if (row.is_registered === false) {
          pills.push('<span class="tag-pill tag-unreg">Unregistered (High Dust)</span>');
        }
        if (row.wants_lucky) {
          pills.push('<span class="tag-pill tag-lucky">Lucky</span>');
        }
        if (row.has_legacy_move) {
          pills.push('<span class="tag-pill tag-legacy">Legacy Move</span>');
        }

        const noteHtml = row.note
          ? '<p class="list-item-note">' + escapeHtml(row.note) + '</p>'
          : '';

        return (
          '<article class="trade-list-item' +
          pausedClass +
          '">' +
          '<img src="' +
          escapeHtml(imgInfo.src) +
          '" alt="' +
          escapeHtml(item.n) +
          '" class="trade-item-img" loading="lazy" onerror="this.onerror=null;this.src=\'assets/ui/ball_ico.png\';">' +
          '<div class="trade-item-body">' +
          '<div class="trade-item-head">' +
          '<span class="pokedex-num">#' +
          escapeHtml(item.p) +
          '</span>' +
          '<h4>' +
          escapeHtml(item.n) +
          '</h4>' +
          '<span class="variant-badge ' +
          escapeHtml(meta.badgeClass) +
          '">' +
          escapeHtml(meta.label) +
          '</span>' +
          '</div>' +
          (pills.length > 0 ? '<div class="tag-pills">' + pills.join('') + '</div>' : '') +
          noteHtml +
          '<div class="trade-item-controls">' +
          '<button type="button" class="btn btn-ghost btn-xs" data-list-op="edit" data-list-type="' +
          listType +
          '" data-key="' +
          escapeHtml(row.variant_key) +
          '">Tags / Note</button>' +
          '<button type="button" class="btn btn-ghost btn-xs" data-list-op="toggle-active" data-list-type="' +
          listType +
          '" data-key="' +
          escapeHtml(row.variant_key) +
          '">' +
          (row.is_active === false ? 'Resume' : 'Pause') +
          '</button>' +
          '<button type="button" class="btn btn-danger-ghost btn-xs" data-list-op="remove" data-list-type="' +
          listType +
          '" data-key="' +
          escapeHtml(row.variant_key) +
          '">Remove</button>' +
          '</div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function render() {
    const guestGate = document.getElementById('lists-auth-gate');
    const workspace = document.getElementById('lists-workspace');
    const gateBtn = document.getElementById('lists-gate-btn');
    const gateText = document.getElementById('lists-gate-text');

    const session = Auth.getSession();

    if (!session || !session.profile) {
      if (guestGate) guestGate.classList.remove('hidden');
      if (workspace) workspace.classList.add('hidden');
      if (gateBtn && gateText) {
        if (!session) {
          gateText.textContent = 'Sign in with Google or Demo Mode to create your Wanted and Can Offer trade lists.';
          gateBtn.textContent = 'Sign In / Try Demo Mode';
        } else {
          gateText.textContent = 'Choose your unique trade username first to start adding Pokémon.';
          gateBtn.textContent = 'Create Trade Handle';
        }
      }
      updateNavBadge(0);
      return;
    }

    if (guestGate) guestGate.classList.add('hidden');
    if (workspace) workspace.classList.remove('hidden');

    const bucket = Store.getCachedListings(session.user.id);
    const totalCount = bucket.want.length + bucket.offer.length;

    const wantCountEl = document.getElementById('lists-want-count');
    const offerCountEl = document.getElementById('lists-offer-count');
    const wantColBadge = document.getElementById('col-want-count');
    const offerColBadge = document.getElementById('col-offer-count');

    if (wantCountEl) wantCountEl.textContent = String(bucket.want.length);
    if (offerCountEl) offerCountEl.textContent = String(bucket.offer.length);
    if (wantColBadge) wantColBadge.textContent = String(bucket.want.length);
    if (offerColBadge) offerColBadge.textContent = String(bucket.offer.length);

    updateNavBadge(totalCount);
    renderQuickAddResults();
    renderListingColumn('want-list-items', bucket.want, 'want');
    renderListingColumn('offer-list-items', bucket.offer, 'offer');
  }

  function updateNavBadge(totalCount) {
    ['nav-lists-badge', 'mobile-lists-badge'].forEach(function (id) {
      const badge = document.getElementById(id);
      if (!badge) return;
      if (totalCount > 0) {
        badge.textContent = String(totalCount);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    });
  }

  function openMetaModal(listType, variantKey) {
    const session = Auth.getSession();
    if (!session) return;
    const row = Store.getListing(session.user.id, listType, variantKey);
    if (!row) return;

    const item = Catalog.getByKey(variantKey) || {
      k: variantKey,
      p: row.pokedex,
      v: row.variant_type,
      n: row.pokemon_name,
      f: ''
    };
    const meta = CONFIG.VARIANT_META[item.v] || CONFIG.VARIANT_META.normal;
    const imgInfo = Catalog.getCardImageInfo(item);

    editingTarget = { listType: listType, variantKey: variantKey };

    const imgEl = document.getElementById('meta-modal-img');
    const nameEl = document.getElementById('meta-modal-name');
    const subEl = document.getElementById('meta-modal-sub');
    const regEl = document.getElementById('meta-registered');
    const luckyEl = document.getElementById('meta-lucky');
    const legacyEl = document.getElementById('meta-legacy');
    const noteEl = document.getElementById('meta-note');

    if (imgEl) imgEl.src = imgInfo.src;
    if (nameEl) nameEl.textContent = '#' + item.p + ' ' + item.n + ' (' + meta.label + ')';
    if (subEl) {
      subEl.textContent =
        listType === 'want' ? 'Wanted Pokémon — Optional Details' : 'Pokémon I Can Offer — Optional Details';
    }
    if (regEl) {
      regEl.value = row.is_registered === true ? 'true' : row.is_registered === false ? 'false' : '';
    }
    if (luckyEl) luckyEl.checked = Boolean(row.wants_lucky);
    if (legacyEl) legacyEl.checked = Boolean(row.has_legacy_move);
    if (noteEl) noteEl.value = row.note || '';

    const modal = document.getElementById('listing-meta-modal');
    if (modal) {
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
    }
  }

  function closeMetaModal() {
    editingTarget = null;
    const modal = document.getElementById('listing-meta-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  async function handleToggle(listType, variantKey) {
    const session = Auth.getSession();
    if (!session) {
      if (PokeSwap.Toast) PokeSwap.Toast('Sign in or start Demo Mode to build your trade lists.', 'info');
      Auth.openSignInModal();
      return;
    }
    if (!session.profile) {
      if (PokeSwap.Toast) PokeSwap.Toast('Create your unique trade username first!', 'info');
      Auth.openProfileModal(true);
      return;
    }

    const item = Catalog.getByKey(variantKey);
    if (!item) return;

    try {
      const res = await Store.toggleListing(session, listType, item);
      const listLabel = listType === 'want' ? 'Wanted' : 'Can Offer';
      if (PokeSwap.Toast) {
        PokeSwap.Toast(
          res.added
            ? 'Added "' + item.n + '" to ' + listLabel + '!'
            : 'Removed "' + item.n + '" from ' + listLabel + '.',
          res.added ? 'success' : 'info'
        );
      }
      render();
      notifyChange();
    } catch (err) {
      if (PokeSwap.Toast) PokeSwap.Toast(err.message || 'Could not update trade list.', 'error');
    }
  }

  function bindEvents() {
    const gateBtn = document.getElementById('lists-gate-btn');
    if (gateBtn) {
      gateBtn.addEventListener('click', function () {
        const session = Auth.getSession();
        if (!session) Auth.openSignInModal();
        else Auth.openProfileModal(true);
      });
    }

    const quickInput = document.getElementById('lists-quick-search');
    const quickClear = document.getElementById('lists-quick-clear');
    if (quickInput) {
      quickInput.addEventListener('input', function () {
        clearTimeout(quickTimer);
        quickTimer = setTimeout(function () {
          quickQuery = quickInput.value;
          renderQuickAddResults();
        }, 120);
      });
    }
    if (quickClear && quickInput) {
      quickClear.addEventListener('click', function () {
        quickInput.value = '';
        quickQuery = '';
        renderQuickAddResults();
        quickInput.focus();
      });
    }

    const quickResults = document.getElementById('lists-quick-results');
    if (quickResults) {
      quickResults.addEventListener('click', function (e) {
        const btn = e.target.closest('button[data-quick-action]');
        if (!btn) return;
        handleToggle(btn.getAttribute('data-quick-action'), btn.getAttribute('data-key'));
      });
    }

    const workspace = document.getElementById('lists-workspace');
    if (workspace) {
      workspace.addEventListener('click', async function (e) {
        const opBtn = e.target.closest('button[data-list-op]');
        if (opBtn) {
          const op = opBtn.getAttribute('data-list-op');
          const listType = opBtn.getAttribute('data-list-type');
          const key = opBtn.getAttribute('data-key');
          const session = Auth.getSession();
          if (!session) return;

          if (op === 'edit') {
            openMetaModal(listType, key);
          } else if (op === 'remove') {
            await Store.removeListing(session, listType, key);
            if (PokeSwap.Toast) PokeSwap.Toast('Removed from your list.', 'info');
            render();
            notifyChange();
          } else if (op === 'toggle-active') {
            const existing = Store.getListing(session.user.id, listType, key);
            if (!existing) return;
            await Store.updateListingMeta(session, listType, key, {
              is_registered: existing.is_registered,
              wants_lucky: existing.wants_lucky,
              has_legacy_move: existing.has_legacy_move,
              note: existing.note,
              is_active: existing.is_active === false
            });
            render();
            notifyChange();
          }
          return;
        }

        const clearBtn = e.target.closest('button[data-clear-list]');
        if (clearBtn) {
          const listType = clearBtn.getAttribute('data-clear-list');
          const session = Auth.getSession();
          if (!session) return;
          const bucket = Store.getCachedListings(session.user.id);
          const count = listType === 'want' ? bucket.want.length : bucket.offer.length;
          if (count === 0) return;
          if (!global.confirm('Clear all ' + count + ' Pokémon from your ' + (listType === 'want' ? 'Wanted' : 'Can Offer') + ' list?')) {
            return;
          }
          await Store.clearListingsByType(session, listType);
          if (PokeSwap.Toast) PokeSwap.Toast('Cleared list.', 'info');
          render();
          notifyChange();
        }
      });
    }

    const metaClose = document.getElementById('meta-modal-close');
    if (metaClose) metaClose.addEventListener('click', closeMetaModal);

    const metaForm = document.getElementById('listing-meta-form');
    if (metaForm) {
      metaForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (!editingTarget) return;
        const session = Auth.getSession();
        if (!session) return;

        const regVal = document.getElementById('meta-registered').value;
        const patch = {
          is_registered: regVal === 'true' ? true : regVal === 'false' ? false : null,
          wants_lucky: document.getElementById('meta-lucky').checked,
          has_legacy_move: document.getElementById('meta-legacy').checked,
          note: document.getElementById('meta-note').value,
          is_active: true
        };

        await Store.updateListingMeta(session, editingTarget.listType, editingTarget.variantKey, patch);
        closeMetaModal();
        if (PokeSwap.Toast) PokeSwap.Toast('Trade details saved!', 'success');
        render();
        notifyChange();
      });
    }
  }

  function init(onChanged) {
    onListsChangedCb = onChanged;
    bindEvents();
  }

  PokeSwap.Lists = {
    init: init,
    render: render,
    handleToggle: handleToggle
  };
})(window);
