/**
 * PokéSwap GO — Unified Data Store (Supabase + Demo Mode Fallback)
 * Part 2 scope: Auth session, public Trainer Profile, and Private PoGO Info.
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const CONFIG = PokeSwap.CONFIG;

  const STORAGE_KEYS = {
    SESSION: 'pokeswap_demo_session_v1',
    PROFILES: 'pokeswap_demo_profiles_v1',
    PRIVATE: 'pokeswap_demo_private_v1'
  };

  // Seeded demo trainer handles so username uniqueness checks work immediately in Demo Mode
  const SEEDED_USERNAMES = [
    'kanto_ace',
    'mystic_priya',
    'valor_kenji',
    'instinct_leo',
    'shiny_hunter_dev',
    'gmax_maya',
    'johto_sam',
    'hoenn_tara'
  ];

  let supabaseClient = null;

  function readJSON(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // Ignore storage quota errors in restricted browsing modes
    }
  }

  function getMode() {
    if (CONFIG.isSupabaseConfigured() && global.supabase && typeof global.supabase.createClient === 'function') {
      return 'supabase';
    }
    return 'demo';
  }

  function ensureSupabaseClient() {
    if (getMode() !== 'supabase') return null;
    if (!supabaseClient) {
      supabaseClient = global.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
    }
    return supabaseClient;
  }

  function normalizeFriendCode(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    return digits;
  }

  function formatFriendCode(raw) {
    const digits = normalizeFriendCode(raw);
    if (digits.length !== 12) return digits;
    return digits.slice(0, 4) + ' ' + digits.slice(4, 8) + ' ' + digits.slice(8, 12);
  }

  async function init() {
    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const res = await client.auth.getSession();
      const session = res && res.data ? res.data.session : null;
      if (!session || !session.user) return null;

      const user = {
        id: session.user.id,
        email: session.user.email || '',
        googleName: (session.user.user_metadata && (session.user.user_metadata.full_name || session.user.user_metadata.name)) || 'Trainer',
        avatarUrl: (session.user.user_metadata && session.user.user_metadata.avatar_url) || ''
      };

      const profRes = await client.from('profiles').select('*').eq('id', user.id).maybeSingle();
      const privRes = await client.from('private_trainer_info').select('*').eq('user_id', user.id).maybeSingle();

      return {
        mode: 'supabase',
        user: user,
        profile: profRes.data || null,
        privateInfo: privRes.data || null
      };
    }

    // Demo Mode session restore
    const demoSession = readJSON(STORAGE_KEYS.SESSION, null);
    if (!demoSession || !demoSession.user) return null;

    const profiles = readJSON(STORAGE_KEYS.PROFILES, {});
    const privates = readJSON(STORAGE_KEYS.PRIVATE, {});

    return {
      mode: 'demo',
      user: demoSession.user,
      profile: profiles[demoSession.user.id] || null,
      privateInfo: privates[demoSession.user.id] || null
    };
  }

  async function signInWithGoogle() {
    if (getMode() !== 'supabase') {
      const err = new Error('SUPABASE_NOT_CONFIGURED');
      err.code = 'SUPABASE_NOT_CONFIGURED';
      throw err;
    }
    const client = ensureSupabaseClient();
    const res = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: global.location.href.split('#')[0]
      }
    });
    if (res.error) throw res.error;
    return res.data;
  }

  async function signInDemo(emailInput, nameInput) {
    const email = String(emailInput || 'trainer.demo@gmail.com').trim();
    const googleName = String(nameInput || 'Demo Google Trainer').trim();
    const userId = 'demo_' + email.toLowerCase().replace(/[^a-z0-9]/g, '_');

    const user = {
      id: userId,
      email: email,
      googleName: googleName,
      avatarUrl: ''
    };

    writeJSON(STORAGE_KEYS.SESSION, { user: user, signedInAt: new Date().toISOString() });
    return init();
  }

  async function signOut() {
    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      await client.auth.signOut();
      return;
    }
    try {
      global.localStorage.removeItem(STORAGE_KEYS.SESSION);
    } catch (e) {
      // Ignore
    }
  }

  async function isUsernameAvailable(username, currentUserId) {
    const clean = String(username || '').trim();
    if (!CONFIG.USERNAME_REGEX.test(clean)) {
      return { available: false, reason: 'Use 3–20 characters: letters, numbers, or underscores.' };
    }

    const lower = clean.toLowerCase();

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      let query = client.from('profiles').select('id').ilike('username', clean);
      if (currentUserId) {
        query = query.neq('id', currentUserId);
      }
      const res = await query.limit(1);
      if (res.error) {
        return { available: false, reason: 'Could not verify availability right now.' };
      }
      const taken = Array.isArray(res.data) && res.data.length > 0;
      return {
        available: !taken,
        reason: taken ? '@' + clean + ' is already taken.' : '@' + clean + ' is available!'
      };
    }

    // Demo Mode uniqueness check
    if (SEEDED_USERNAMES.indexOf(lower) !== -1) {
      return { available: false, reason: '@' + clean + ' is already taken by another trainer.' };
    }

    const profiles = readJSON(STORAGE_KEYS.PROFILES, {});
    const ids = Object.keys(profiles);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (currentUserId && id === currentUserId) continue;
      const p = profiles[id];
      if (p && p.username && p.username.toLowerCase() === lower) {
        return { available: false, reason: '@' + clean + ' is already taken.' };
      }
    }

    return { available: true, reason: '@' + clean + ' is available!' };
  }

  async function saveProfileAndPrivacy(session, profileInput, privateInput) {
    if (!session || !session.user) {
      throw new Error('You must be signed in to save your profile.');
    }

    const username = String(profileInput.username || '').trim();
    if (!CONFIG.USERNAME_REGEX.test(username)) {
      throw new Error('Trade handle must be 3–20 characters (letters, numbers, underscores).');
    }

    const pogoIgn = String((privateInput && privateInput.pogo_ign) || '').trim();
    if (pogoIgn && pogoIgn.toLowerCase() === username.toLowerCase()) {
      throw new Error('Your trade username must be DIFFERENT from your Pokémon GO In-Game Name.');
    }

    const friendCode = normalizeFriendCode(privateInput && privateInput.friend_code);
    if (friendCode && !CONFIG.FRIEND_CODE_REGEX.test(friendCode)) {
      throw new Error('Pokémon GO Friend Code must be exactly 12 digits (or leave it blank).');
    }

    const avail = await isUsernameAvailable(username, session.user.id);
    if (!avail.available) {
      throw new Error(avail.reason);
    }

    const profileRecord = {
      id: session.user.id,
      username: username,
      team: profileInput.team || 'none',
      region_city: String(profileInput.region_city || '').trim().slice(0, 60),
      trade_style: profileInput.trade_style || 'flexible',
      default_match_mode: profileInput.default_match_mode || 'mutual_only',
      avatar_url: session.user.avatarUrl || '',
      last_active_at: new Date().toISOString()
    };

    const privateRecord = {
      user_id: session.user.id,
      pogo_ign: pogoIgn.slice(0, 30),
      friend_code: friendCode,
      updated_at: new Date().toISOString()
    };

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const profUpsert = await client.from('profiles').upsert(profileRecord).select().single();
      if (profUpsert.error) throw profUpsert.error;

      const privUpsert = await client.from('private_trainer_info').upsert(privateRecord).select().single();
      if (privUpsert.error) throw privUpsert.error;

      return {
        mode: 'supabase',
        user: session.user,
        profile: profUpsert.data,
        privateInfo: privUpsert.data
      };
    }

    const profiles = readJSON(STORAGE_KEYS.PROFILES, {});
    const privates = readJSON(STORAGE_KEYS.PRIVATE, {});
    if (!profiles[session.user.id]) {
      profileRecord.created_at = new Date().toISOString();
    } else {
      profileRecord.created_at = profiles[session.user.id].created_at;
    }

    profiles[session.user.id] = profileRecord;
    privates[session.user.id] = privateRecord;

    writeJSON(STORAGE_KEYS.PROFILES, profiles);
    writeJSON(STORAGE_KEYS.PRIVATE, privates);

    return {
      mode: 'demo',
      user: session.user,
      profile: profileRecord,
      privateInfo: privateRecord
    };
  }

  PokeSwap.Store = {
    getMode: getMode,
    getSupabaseClient: ensureSupabaseClient,
    init: init,
    signInWithGoogle: signInWithGoogle,
    signInDemo: signInDemo,
    signOut: signOut,
    isUsernameAvailable: isUsernameAvailable,
    saveProfileAndPrivacy: saveProfileAndPrivacy,
    normalizeFriendCode: normalizeFriendCode,
    formatFriendCode: formatFriendCode
  };
})(window);
