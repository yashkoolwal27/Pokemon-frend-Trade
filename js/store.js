/**
 * PokéSwap GO — Unified Data Store (Supabase + Demo Mode Fallback)
 * Handles Auth session, Trainer Profile, Private PoGO Info, and Trade Listings.
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const CONFIG = PokeSwap.CONFIG;

  const STORAGE_KEYS = {
    SESSION: 'pokeswap_demo_session_v1',
    PROFILES: 'pokeswap_demo_profiles_v1',
    PRIVATE: 'pokeswap_demo_private_v1',
    LISTINGS: 'pokeswap_demo_listings_v1'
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
  let activeUserId = null;
  let activeMode = null; // 'supabase' | 'demo' | null
  const cachedListingsByUser = new Map();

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

  function hasSupabaseClient() {
    return Boolean(
      CONFIG.isSupabaseConfigured() && global.supabase && typeof global.supabase.createClient === 'function'
    );
  }

  function getMode() {
    if (activeMode) return activeMode;
    const demoSession = readJSON(STORAGE_KEYS.SESSION, null);
    if (demoSession && demoSession.user) return 'demo';
    return hasSupabaseClient() ? 'supabase' : 'demo';
  }

  function ensureSupabaseClient() {
    if (!hasSupabaseClient()) return null;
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

  async function buildSupabaseSessionPayload(client, authUser) {
    const user = {
      id: authUser.id,
      email: authUser.email || '',
      googleName:
        (authUser.user_metadata && (authUser.user_metadata.full_name || authUser.user_metadata.name)) ||
        'Trainer',
      avatarUrl: (authUser.user_metadata && authUser.user_metadata.avatar_url) || ''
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

  async function init() {
    if (hasSupabaseClient()) {
      const client = ensureSupabaseClient();
      const res = await client.auth.getSession();
      const session = res && res.data ? res.data.session : null;
      if (session && session.user) {
        activeMode = 'supabase';
        try {
          global.localStorage.removeItem(STORAGE_KEYS.SESSION);
        } catch (e) {
          // Ignore
        }
        return buildSupabaseSessionPayload(client, session.user);
      }
    }

    // Demo Mode session restore
    const demoSession = readJSON(STORAGE_KEYS.SESSION, null);
    if (!demoSession || !demoSession.user) {
      activeMode = hasSupabaseClient() ? 'supabase' : 'demo';
      return null;
    }

    activeMode = 'demo';
    const profiles = readJSON(STORAGE_KEYS.PROFILES, {});
    const privates = readJSON(STORAGE_KEYS.PRIVATE, {});

    return {
      mode: 'demo',
      user: demoSession.user,
      profile: profiles[demoSession.user.id] || null,
      privateInfo: privates[demoSession.user.id] || null
    };
  }

  function subscribeAuthState(callback) {
    if (!hasSupabaseClient()) return;
    const client = ensureSupabaseClient();
    client.auth.onAuthStateChange(async function (event, session) {
      if (event === 'SIGNED_IN' && session && session.user) {
        activeMode = 'supabase';
        try {
          global.localStorage.removeItem(STORAGE_KEYS.SESSION);
        } catch (e) {
          // Ignore
        }
        const payload = await buildSupabaseSessionPayload(client, session.user);
        callback(payload);
      } else if (event === 'SIGNED_OUT') {
        activeUserId = null;
        const demoSession = readJSON(STORAGE_KEYS.SESSION, null);
        if (!demoSession) {
          activeMode = 'supabase';
          callback(null);
        }
      }
    });
  }

  async function signInWithGoogle() {
    if (!hasSupabaseClient()) {
      const err = new Error('SUPABASE_NOT_CONFIGURED');
      err.code = 'SUPABASE_NOT_CONFIGURED';
      throw err;
    }
    if (global.location && global.location.protocol === 'file:') {
      const err = new Error(
        'Google Sign-In cannot redirect to file:// URLs. Run start_local_server.ps1 (http://localhost:8080) or deploy to HTTPS, or use Demo Mode below.'
      );
      err.code = 'FILE_PROTOCOL_OAUTH';
      throw err;
    }
    activeMode = 'supabase';
    const client = ensureSupabaseClient();
    const res = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: global.location.origin + global.location.pathname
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

    activeMode = 'demo';
    writeJSON(STORAGE_KEYS.SESSION, { user: user, signedInAt: new Date().toISOString() });
    return init();
  }

  async function signOut() {
    const prevMode = getMode();
    activeUserId = null;
    try {
      global.localStorage.removeItem(STORAGE_KEYS.SESSION);
    } catch (e) {
      // Ignore
    }
    if (prevMode === 'supabase' && hasSupabaseClient()) {
      const client = ensureSupabaseClient();
      await client.auth.signOut();
    }
    activeMode = hasSupabaseClient() ? 'supabase' : 'demo';
  }

  async function isUsernameAvailable(username, currentUserId) {
    const clean = String(username || '').trim();
    if (!CONFIG.USERNAME_REGEX.test(clean)) {
      return { available: false, reason: 'Use 3–20 characters: letters, numbers, or underscores.' };
    }

    const lower = clean.toLowerCase();

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const res = await client.rpc('is_username_available', { p_username: clean });
      if (res.error) {
        return { available: false, reason: 'Could not verify availability right now.' };
      }
      const available = Boolean(res.data);
      return {
        available: available,
        reason: available ? '@' + clean + ' is available!' : '@' + clean + ' is already taken.'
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

  function buildListingBucket(rows) {
    const want = [];
    const offer = [];
    const wantKeys = new Set();
    const offerKeys = new Set();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r || !r.variant_key) continue;
      if (r.list_type === 'want') {
        want.push(r);
        wantKeys.add(r.variant_key);
      } else if (r.list_type === 'offer') {
        offer.push(r);
        offerKeys.add(r.variant_key);
      }
    }

    want.sort(function (a, b) {
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
    offer.sort(function (a, b) {
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });

    return { want: want, offer: offer, wantKeys: wantKeys, offerKeys: offerKeys };
  }

  async function loadUserListings(session) {
    if (!session || !session.user) {
      activeUserId = null;
      return buildListingBucket([]);
    }

    const userId = session.user.id;
    activeUserId = userId;

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const res = await client
        .from('trade_listings')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      const rows = !res.error && Array.isArray(res.data) ? res.data : [];
      const bucket = buildListingBucket(rows);
      cachedListingsByUser.set(userId, bucket);
      return bucket;
    }

    const allDemo = readJSON(STORAGE_KEYS.LISTINGS, {});
    const userRows = Array.isArray(allDemo[userId]) ? allDemo[userId] : [];
    const bucket = buildListingBucket(userRows);
    cachedListingsByUser.set(userId, bucket);
    return bucket;
  }

  function getCachedListings(userId) {
    const uid = userId || activeUserId;
    if (!uid) return buildListingBucket([]);
    if (!cachedListingsByUser.has(uid)) {
      const allDemo = readJSON(STORAGE_KEYS.LISTINGS, {});
      const userRows = Array.isArray(allDemo[uid]) ? allDemo[uid] : [];
      cachedListingsByUser.set(uid, buildListingBucket(userRows));
    }
    return cachedListingsByUser.get(uid);
  }

  function hasListing(userId, listType, variantKey) {
    if (!userId) return false;
    const bucket = getCachedListings(userId);
    return listType === 'want' ? bucket.wantKeys.has(variantKey) : bucket.offerKeys.has(variantKey);
  }

  function getListing(userId, listType, variantKey) {
    if (!userId) return null;
    const bucket = getCachedListings(userId);
    const list = listType === 'want' ? bucket.want : bucket.offer;
    for (let i = 0; i < list.length; i++) {
      if (list[i].variant_key === variantKey) return list[i];
    }
    return null;
  }

  function saveDemoBucket(userId, bucket) {
    const allDemo = readJSON(STORAGE_KEYS.LISTINGS, {});
    allDemo[userId] = bucket.want.concat(bucket.offer);
    writeJSON(STORAGE_KEYS.LISTINGS, allDemo);
    cachedListingsByUser.set(userId, buildListingBucket(allDemo[userId]));
  }

  async function toggleListing(session, listType, variantItem) {
    if (!session || !session.user) throw new Error('Sign in required.');
    if (!variantItem || !variantItem.k) throw new Error('Invalid Pokémon variant.');
    if (listType !== 'want' && listType !== 'offer') throw new Error('Invalid list type.');

    const userId = session.user.id;
    activeUserId = userId;
    const existing = getListing(userId, listType, variantItem.k);

    if (existing) {
      await removeListing(session, listType, variantItem.k);
      return { added: false, listing: null };
    }

    const newRow = {
      id: 'lst_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      user_id: userId,
      list_type: listType,
      variant_key: variantItem.k,
      pokedex: variantItem.p,
      variant_type: variantItem.v,
      pokemon_name: variantItem.n,
      is_registered: null,
      wants_lucky: false,
      has_legacy_move: false,
      note: '',
      is_active: true,
      created_at: new Date().toISOString()
    };

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const payload = {
        user_id: newRow.user_id,
        list_type: newRow.list_type,
        variant_key: newRow.variant_key,
        pokedex: newRow.pokedex,
        variant_type: newRow.variant_type,
        pokemon_name: newRow.pokemon_name,
        is_registered: newRow.is_registered,
        wants_lucky: newRow.wants_lucky,
        has_legacy_move: newRow.has_legacy_move,
        note: newRow.note,
        is_active: newRow.is_active
      };
      const res = await client.from('trade_listings').insert(payload).select().single();
      if (res.error) throw res.error;
      await loadUserListings(session);
      return { added: true, listing: res.data };
    }

    const bucket = getCachedListings(userId);
    const merged = bucket.want.concat(bucket.offer);
    merged.push(newRow);
    const updatedBucket = buildListingBucket(merged);
    saveDemoBucket(userId, updatedBucket);
    return { added: true, listing: newRow };
  }

  async function updateListingMeta(session, listType, variantKey, patch) {
    if (!session || !session.user) throw new Error('Sign in required.');
    const userId = session.user.id;

    const cleanPatch = {
      is_registered:
        patch.is_registered === true ? true : patch.is_registered === false ? false : null,
      wants_lucky: Boolean(patch.wants_lucky),
      has_legacy_move: Boolean(patch.has_legacy_move),
      note: String(patch.note || '').trim().slice(0, 120),
      is_active: patch.is_active !== false
    };

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const res = await client
        .from('trade_listings')
        .update(cleanPatch)
        .eq('user_id', userId)
        .eq('list_type', listType)
        .eq('variant_key', variantKey)
        .select()
        .single();
      if (res.error) throw res.error;
      await loadUserListings(session);
      return res.data;
    }

    const bucket = getCachedListings(userId);
    const allRows = bucket.want.concat(bucket.offer).map(function (r) {
      if (r.list_type === listType && r.variant_key === variantKey) {
        return Object.assign({}, r, cleanPatch);
      }
      return r;
    });
    const updatedBucket = buildListingBucket(allRows);
    saveDemoBucket(userId, updatedBucket);
    return getListing(userId, listType, variantKey);
  }

  async function removeListing(session, listType, variantKey) {
    if (!session || !session.user) throw new Error('Sign in required.');
    const userId = session.user.id;

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const res = await client
        .from('trade_listings')
        .delete()
        .eq('user_id', userId)
        .eq('list_type', listType)
        .eq('variant_key', variantKey);
      if (res.error) throw res.error;
      await loadUserListings(session);
      return;
    }

    const bucket = getCachedListings(userId);
    const remaining = bucket.want.concat(bucket.offer).filter(function (r) {
      return !(r.list_type === listType && r.variant_key === variantKey);
    });
    saveDemoBucket(userId, buildListingBucket(remaining));
  }

  async function clearListingsByType(session, listType) {
    if (!session || !session.user) throw new Error('Sign in required.');
    const userId = session.user.id;

    if (getMode() === 'supabase') {
      const client = ensureSupabaseClient();
      const res = await client
        .from('trade_listings')
        .delete()
        .eq('user_id', userId)
        .eq('list_type', listType);
      if (res.error) throw res.error;
      await loadUserListings(session);
      return;
    }

    const bucket = getCachedListings(userId);
    const remaining = listType === 'want' ? bucket.offer : bucket.want;
    saveDemoBucket(userId, buildListingBucket(remaining));
  }

  function getUserTradeCountsByKey() {
    const counts = new Map();
    if (!activeUserId) return counts;
    const bucket = getCachedListings(activeUserId);

    for (let i = 0; i < bucket.want.length; i++) {
      const r = bucket.want[i];
      if (r.is_active === false) continue;
      const cur = counts.get(r.variant_key) || { wants: 0, offers: 0 };
      cur.wants += 1;
      counts.set(r.variant_key, cur);
    }

    for (let i = 0; i < bucket.offer.length; i++) {
      const r = bucket.offer[i];
      if (r.is_active === false) continue;
      const cur = counts.get(r.variant_key) || { wants: 0, offers: 0 };
      cur.offers += 1;
      counts.set(r.variant_key, cur);
    }

    return counts;
  }

  PokeSwap.Store = {
    getMode: getMode,
    hasSupabaseClient: hasSupabaseClient,
    getSupabaseClient: ensureSupabaseClient,
    init: init,
    subscribeAuthState: subscribeAuthState,
    signInWithGoogle: signInWithGoogle,
    signInDemo: signInDemo,
    signOut: signOut,
    isUsernameAvailable: isUsernameAvailable,
    saveProfileAndPrivacy: saveProfileAndPrivacy,
    loadUserListings: loadUserListings,
    getCachedListings: getCachedListings,
    hasListing: hasListing,
    getListing: getListing,
    toggleListing: toggleListing,
    updateListingMeta: updateListingMeta,
    removeListing: removeListing,
    clearListingsByType: clearListingsByType,
    getUserTradeCountsByKey: getUserTradeCountsByKey,
    normalizeFriendCode: normalizeFriendCode,
    formatFriendCode: formatFriendCode
  };
})(window);
