/**
 * PokéSwap GO — Auth, Unique Username Onboarding & Profile Modal Controller
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const Store = PokeSwap.Store;
  const Locations = PokeSwap.Locations;

  let currentSession = null;
  let checkTimer = null;
  const listeners = [];

  function notify() {
    for (let i = 0; i < listeners.length; i++) {
      try {
        listeners[i](currentSession);
      } catch (e) {
        // Isolate subscriber errors
      }
    }
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
  }

  function getSession() {
    return currentSession;
  }

  function setModalVisible(id, visible) {
    const el = document.getElementById(id);
    if (!el) return;
    if (visible) {
      el.classList.remove('hidden');
      el.setAttribute('aria-hidden', 'false');
    } else {
      el.classList.add('hidden');
      el.setAttribute('aria-hidden', 'true');
    }
  }

  function openSignInModal() {
    const notice = document.getElementById('auth-supabase-notice');
    if (notice) {
      const isFile = global.location && global.location.protocol === 'file:';
      if (!Store.hasSupabaseClient()) {
        notice.classList.remove('hidden');
      } else if (isFile) {
        notice.innerHTML =
          '<strong>Local File Notice:</strong> Google OAuth requires <code>http://localhost:8080</code> (run <code>start_local_server.ps1</code>) or your HTTPS URL. You can also test everything offline in Demo Mode below!';
        notice.classList.remove('hidden');
      } else {
        notice.classList.add('hidden');
      }
    }
    setModalVisible('auth-modal', true);
  }

  function closeSignInModal() {
    setModalVisible('auth-modal', false);
  }

  function openProfileModal(isOnboarding) {
    if (!currentSession) {
      openSignInModal();
      return;
    }

    const titleEl = document.getElementById('profile-modal-title');
    const subEl = document.getElementById('profile-modal-subtitle');
    const closeBtn = document.getElementById('profile-modal-close');
    const submitBtn = document.getElementById('profile-save-btn');
    const errorEl = document.getElementById('profile-form-error');

    const profile = currentSession.profile || {};
    const priv = currentSession.privateInfo || {};

    if (isOnboarding) {
      if (titleEl) titleEl.textContent = 'Create Your Unique Trade Handle';
      if (subEl) {
        subEl.textContent =
          'Signed in as ' +
          currentSession.user.email +
          '. Pick a trade username DIFFERENT from your Pokémon GO In-Game Name.';
      }
      if (closeBtn) closeBtn.classList.add('hidden');
      if (submitBtn) submitBtn.textContent = 'Save Handle & Continue';
    } else {
      if (titleEl) titleEl.textContent = 'Trainer Profile & Privacy';
      if (subEl) subEl.textContent = 'Update your public trade handle, optional region, and private PoGO info.';
      if (closeBtn) closeBtn.classList.remove('hidden');
      if (submitBtn) submitBtn.textContent = 'Save Changes';
    }

    if (errorEl) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }

    const parsedLoc = Locations ? Locations.parseLocation(profile.region_city) : { country: '', state: '' };
    populateCountryDropdown(parsedLoc.country);
    populateStateDropdown(parsedLoc.country, parsedLoc.state);

    let mappedStyle = profile.trade_style || 'cannot_fly';
    if (mappedStyle === 'local_only') mappedStyle = 'cannot_fly';
    else if (mappedStyle === 'remote_event') mappedStyle = 'can_fly';

    document.getElementById('input-username').value = profile.username || '';
    document.getElementById('input-team').value = profile.team || 'none';
    document.getElementById('input-trade-style').value = mappedStyle;
    document.getElementById('input-match-mode').value = profile.default_match_mode || 'mutual_only';
    document.getElementById('input-pogo-ign').value = priv.pogo_ign || '';
    document.getElementById('input-friend-code').value = priv.friend_code
      ? Store.formatFriendCode(priv.friend_code)
      : '';

    updateTeamPreview(profile.team || 'none');
    validateUsernameLive();
    setModalVisible('profile-modal', true);
  }

  function closeProfileModal() {
    if (currentSession && !currentSession.profile) {
      // Force completing unique username onboarding first
      return;
    }
    setModalVisible('profile-modal', false);
  }

  function populateCountryDropdown(selectedCountry) {
    const countryEl = document.getElementById('input-country');
    if (!countryEl || !Locations) return;
    const countries = Locations.getCountries();
    countryEl.innerHTML =
      '<option value="">Global / Prefer Not to Say</option>' +
      countries
        .map(function (c) {
          return '<option value="' + c.replace(/"/g, '&quot;') + '">' + c + '</option>';
        })
        .join('');
    countryEl.value = selectedCountry || '';
  }

  function populateStateDropdown(country, selectedState) {
    const stateEl = document.getElementById('input-state');
    if (!stateEl || !Locations) return;
    if (!country) {
      stateEl.innerHTML = '<option value="">Select Country first</option>';
      stateEl.disabled = true;
      return;
    }
    const states = Locations.getStates(country);
    stateEl.disabled = false;
    if (states.length === 0) {
      stateEl.innerHTML = '<option value="">All Regions / Any City</option>';
      stateEl.value = '';
      return;
    }
    stateEl.innerHTML =
      '<option value="">All States / Regions</option>' +
      states
        .map(function (s) {
          return '<option value="' + s.replace(/"/g, '&quot;') + '">' + s + '</option>';
        })
        .join('');
    stateEl.value = selectedState && states.indexOf(selectedState) !== -1 ? selectedState : '';
  }

  function updateTeamPreview(teamKey) {
    const img = document.getElementById('team-preview-icon');
    const teamMeta = PokeSwap.CONFIG.TEAMS[teamKey] || PokeSwap.CONFIG.TEAMS.none;
    if (img && teamMeta) {
      img.src = teamMeta.icon;
      img.alt = teamMeta.label;
    }
  }

  function setStatusIndicator(state, text) {
    const statusEl = document.getElementById('username-status');
    if (!statusEl) return;
    statusEl.className = 'field-status ' + state;
    statusEl.textContent = text;
  }

  function validateUsernameLive() {
    const usernameInput = document.getElementById('input-username');
    const ignInput = document.getElementById('input-pogo-ign');
    if (!usernameInput) return;

    const val = usernameInput.value.trim();
    const ignVal = ignInput ? ignInput.value.trim() : '';

    if (!val) {
      setStatusIndicator('neutral', 'Letters, numbers, and underscores only (3–20 chars).');
      return;
    }

    if (ignVal && val.toLowerCase() === ignVal.toLowerCase()) {
      setStatusIndicator('invalid', 'Must be DIFFERENT from your Pokémon GO In-Game Name!');
      return;
    }

    setStatusIndicator('checking', 'Checking availability...');
    clearTimeout(checkTimer);
    checkTimer = setTimeout(async function () {
      const uid = currentSession && currentSession.user ? currentSession.user.id : null;
      const result = await Store.isUsernameAvailable(val, uid);
      // Re-check IGN match in case user edited IGN while waiting
      const latestIgn = ignInput ? ignInput.value.trim() : '';
      if (latestIgn && val.toLowerCase() === latestIgn.toLowerCase()) {
        setStatusIndicator('invalid', 'Must be DIFFERENT from your Pokémon GO In-Game Name!');
        return;
      }
      setStatusIndicator(result.available ? 'valid' : 'invalid', result.reason);
    }, 220);
  }

  async function handleGoogleLogin() {
    const notice = document.getElementById('auth-supabase-notice');
    try {
      await Store.signInWithGoogle();
    } catch (err) {
      if (err && err.code === 'SUPABASE_NOT_CONFIGURED') {
        if (notice) notice.classList.remove('hidden');
        if (PokeSwap.Toast) {
          PokeSwap.Toast('Supabase keys are not configured yet — use Demo Mode below to test live now!', 'info');
        }
      } else if (PokeSwap.Toast) {
        PokeSwap.Toast(err.message || 'Google Sign-In failed.', 'error');
      }
    }
  }

  async function handleDemoLogin(email, name) {
    currentSession = await Store.signInDemo(email, name);
    closeSignInModal();
    notify();

    if (!currentSession.profile) {
      openProfileModal(true);
    } else if (PokeSwap.Toast) {
      PokeSwap.Toast('Welcome back, @' + currentSession.profile.username + '!', 'success');
    }
  }

  async function handleProfileSubmit(event) {
    event.preventDefault();
    const errorEl = document.getElementById('profile-form-error');
    const saveBtn = document.getElementById('profile-save-btn');
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }

    const countryVal = document.getElementById('input-country').value;
    const stateVal = document.getElementById('input-state').value;
    const regionStr = Locations ? Locations.formatLocation(countryVal, stateVal) : countryVal;

    const profileInput = {
      username: document.getElementById('input-username').value,
      team: document.getElementById('input-team').value,
      region_city: regionStr,
      trade_style: document.getElementById('input-trade-style').value,
      default_match_mode: document.getElementById('input-match-mode').value
    };

    const privateInput = {
      pogo_ign: document.getElementById('input-pogo-ign').value,
      friend_code: document.getElementById('input-friend-code').value
    };

    if (saveBtn) saveBtn.disabled = true;
    try {
      const wasOnboarding = !(currentSession && currentSession.profile);
      currentSession = await Store.saveProfileAndPrivacy(currentSession, profileInput, privateInput);
      setModalVisible('profile-modal', false);
      notify();
      if (PokeSwap.Toast) {
        PokeSwap.Toast(
          wasOnboarding
            ? 'Trade handle @' + currentSession.profile.username + ' created!'
            : 'Trainer profile updated!',
          'success'
        );
      }
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err.message || 'Could not save profile.';
        errorEl.classList.remove('hidden');
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  async function signOut() {
    await Store.signOut();
    currentSession = null;
    notify();
    if (PokeSwap.Toast) {
      PokeSwap.Toast('Signed out.', 'info');
    }
  }

  function bindEvents() {
    const googleBtn = document.getElementById('btn-google-signin');
    if (googleBtn) googleBtn.addEventListener('click', handleGoogleLogin);

    const demoForm = document.getElementById('demo-signin-form');
    if (demoForm) {
      demoForm.addEventListener('submit', function (e) {
        e.preventDefault();
        const email = document.getElementById('demo-email-input').value;
        const name = document.getElementById('demo-name-input').value;
        handleDemoLogin(email, name);
      });
    }

    const authClose = document.getElementById('auth-modal-close');
    if (authClose) authClose.addEventListener('click', closeSignInModal);

    const profileClose = document.getElementById('profile-modal-close');
    if (profileClose) profileClose.addEventListener('click', closeProfileModal);

    const profileForm = document.getElementById('profile-form');
    if (profileForm) profileForm.addEventListener('submit', handleProfileSubmit);

    const usernameInput = document.getElementById('input-username');
    if (usernameInput) usernameInput.addEventListener('input', validateUsernameLive);

    const ignInput = document.getElementById('input-pogo-ign');
    if (ignInput) ignInput.addEventListener('input', validateUsernameLive);

    const teamSelect = document.getElementById('input-team');
    if (teamSelect) {
      teamSelect.addEventListener('change', function () {
        updateTeamPreview(teamSelect.value);
      });
    }

    const countrySelect = document.getElementById('input-country');
    if (countrySelect) {
      countrySelect.addEventListener('change', function () {
        populateStateDropdown(countrySelect.value, '');
      });
    }

    const fcInput = document.getElementById('input-friend-code');
    if (fcInput) {
      fcInput.addEventListener('blur', function () {
        const formatted = Store.formatFriendCode(fcInput.value);
        if (formatted) fcInput.value = formatted;
      });
    }
  }

  async function init() {
    bindEvents();
    Store.subscribeAuthState(function (newSession) {
      currentSession = newSession;
      closeSignInModal();
      notify();
      if (currentSession && !currentSession.profile) {
        openProfileModal(true);
      }
    });
    currentSession = await Store.init();
    notify();
    if (currentSession && !currentSession.profile) {
      openProfileModal(true);
    }
  }

  PokeSwap.Auth = {
    init: init,
    onChange: onChange,
    getSession: getSession,
    openSignInModal: openSignInModal,
    openProfileModal: openProfileModal,
    quickDemoSignIn: function () {
      return handleDemoLogin('trainer.demo@gmail.com', 'Demo Google Trainer');
    },
    signOut: signOut
  };
})(window);
