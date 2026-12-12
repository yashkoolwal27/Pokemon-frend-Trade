/**
 * PokéSwap GO — Real-Time 1-on-1 Trade Chat & Deal Room (Part 5)
 * Works via Supabase Realtime + Postgres RPCs in production, and localStorage in Demo Mode.
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});
  const CONFIG = PokeSwap.CONFIG;
  const Catalog = PokeSwap.Catalog;
  const Store = PokeSwap.Store;
  const Auth = PokeSwap.Auth;
  const Matcher = PokeSwap.Matcher;

  const DEMO_CHAT_KEY = 'pokeswap_demo_chats_v1';

  let conversations = [];
  let activeConvId = null;
  let activeMessages = [];
  let realtimeChannel = null;
  let onListsUpdatedCb = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readDemoChats() {
    try {
      const raw = global.localStorage.getItem(DEMO_CHAT_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function writeDemoChats(data) {
    try {
      global.localStorage.setItem(DEMO_CHAT_KEY, JSON.stringify(data));
    } catch (e) {
      // Ignore
    }
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function updateNavBadge(count) {
    ['nav-chat-badge', 'mobile-chat-badge'].forEach(function (id) {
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

  function unsubscribeRealtime() {
    if (realtimeChannel && Store.getSupabaseClient) {
      const client = Store.getSupabaseClient();
      if (client) {
        client.removeChannel(realtimeChannel);
      }
    }
    realtimeChannel = null;
  }

  function subscribeRealtime(conversationId) {
    unsubscribeRealtime();
    if (Store.getMode() !== 'supabase') return;
    const client = Store.getSupabaseClient();
    if (!client || !conversationId) return;

    realtimeChannel = client
      .channel('chat_' + conversationId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: 'conversation_id=eq.' + conversationId
        },
        async function () {
          if (activeConvId === conversationId) {
            await loadActiveMessages();
            renderMessages();
          }
        }
      )
      .subscribe();
  }

  async function loadConversations() {
    const session = Auth.getSession();
    if (!session || !session.user) {
      conversations = [];
      activeConvId = null;
      activeMessages = [];
      updateNavBadge(0);
      return;
    }

    const uid = session.user.id;

    if (Store.getMode() === 'supabase') {
      const client = Store.getSupabaseClient();
      if (!client) return;

      const convRes = await client
        .from('conversations')
        .select('*')
        .or('user_low.eq.' + uid + ',user_high.eq.' + uid)
        .order('last_message_at', { ascending: false });

      const rows = !convRes.error && Array.isArray(convRes.data) ? convRes.data : [];
      const partnerIds = rows.map(function (c) {
        return c.user_low === uid ? c.user_high : c.user_low;
      });

      const profilesMap = new Map();
      if (partnerIds.length > 0) {
        const profRes = await client.from('profiles').select('*').in('id', partnerIds);
        if (!profRes.error && Array.isArray(profRes.data)) {
          profRes.data.forEach(function (p) {
            profilesMap.set(p.id, p);
          });
        }
      }

      conversations = rows.map(function (c) {
        const partnerId = c.user_low === uid ? c.user_high : c.user_low;
        const partner = profilesMap.get(partnerId) || {
          id: partnerId,
          username: 'trainer',
          team: 'none',
          region_city: '',
          trade_style: 'flexible'
        };
        return {
          id: c.id,
          partner: partner,
          last_message_at: c.last_message_at,
          preview: 'Open to view messages'
        };
      });
    } else {
      const allDemo = readDemoChats();
      const userChats = allDemo[uid] || [];
      conversations = userChats
        .slice()
        .sort(function (a, b) {
          return String(b.last_message_at || '').localeCompare(String(a.last_message_at || ''));
        })
        .map(function (c) {
          const lastMsg = c.messages && c.messages.length ? c.messages[c.messages.length - 1] : null;
          return {
            id: c.id,
            partner: c.partner,
            last_message_at: c.last_message_at,
            preview: lastMsg ? lastMsg.body : 'Start chatting!'
          };
        });
    }

    updateNavBadge(conversations.length);
  }

  async function loadActiveMessages() {
    const session = Auth.getSession();
    if (!session || !activeConvId) {
      activeMessages = [];
      return;
    }

    if (Store.getMode() === 'supabase') {
      const client = Store.getSupabaseClient();
      const res = await client
        .from('messages')
        .select('*')
        .eq('conversation_id', activeConvId)
        .order('created_at', { ascending: true });
      activeMessages = !res.error && Array.isArray(res.data) ? res.data : [];
      return;
    }

    const allDemo = readDemoChats();
    const userChats = allDemo[session.user.id] || [];
    const found = userChats.find(function (c) {
      return c.id === activeConvId;
    });
    activeMessages = found && Array.isArray(found.messages) ? found.messages : [];
  }

  async function openConversationWith(partnerId, partnerUsername) {
    const session = Auth.getSession();
    if (!session) {
      if (PokeSwap.Toast) PokeSwap.Toast('Sign in or start Demo Mode to chat with trainers.', 'info');
      Auth.openSignInModal();
      return;
    }
    if (!session.profile) {
      if (PokeSwap.Toast) PokeSwap.Toast('Create your unique trade username first!', 'info');
      Auth.openProfileModal(true);
      return;
    }

    try {
      if (Store.getMode() === 'supabase') {
        const client = Store.getSupabaseClient();
        const res = await client.rpc('get_or_create_conversation', { p_partner_id: partnerId });
        if (res.error) throw res.error;
        activeConvId = res.data;
      } else {
        const uid = session.user.id;
        const allDemo = readDemoChats();
        const userChats = allDemo[uid] || [];
        let existing = userChats.find(function (c) {
          return c.partner && c.partner.id === partnerId;
        });

        if (!existing) {
          const demoTrainer = Matcher && Matcher.getDemoTrainerById ? Matcher.getDemoTrainerById(partnerId) : null;
          const partnerObj = demoTrainer
            ? {
                id: demoTrainer.id,
                username: demoTrainer.username,
                team: demoTrainer.team,
                region_city: demoTrainer.region_city,
                trade_style: demoTrainer.trade_style
              }
            : {
                id: partnerId,
                username: partnerUsername || 'trainer',
                team: 'none',
                region_city: '',
                trade_style: 'flexible'
              };

          existing = {
            id: 'conv_' + partnerId,
            partner: partnerObj,
            last_message_at: new Date().toISOString(),
            messages: [
              {
                id: 'msg_welcome_' + Date.now(),
                sender_id: partnerObj.id,
                msg_type: 'system',
                body: 'Matched on SyncGO! Propose a swap or say hello below.',
                payload: {},
                created_at: new Date().toISOString()
              }
            ]
          };
          userChats.push(existing);
          allDemo[uid] = userChats;
          writeDemoChats(allDemo);
        }
        activeConvId = existing.id;
      }

      if (typeof PokeSwap.SwitchTab === 'function') {
        PokeSwap.SwitchTab('chat');
      } else {
        await render();
      }
      const ws = document.getElementById('chat-workspace');
      if (ws) ws.classList.add('mobile-in-thread');
    } catch (err) {
      if (PokeSwap.Toast) PokeSwap.Toast(err.message || 'Could not open chat.', 'error');
    }
  }

  function getActiveConversation() {
    for (let i = 0; i < conversations.length; i++) {
      if (conversations[i].id === activeConvId) return conversations[i];
    }
    return null;
  }

  function renderInbox() {
    const inboxEl = document.getElementById('chat-inbox-list');
    if (!inboxEl) return;

    if (conversations.length === 0) {
      inboxEl.innerHTML =
        '<div class="chat-inbox-empty">' +
        '<p>No conversations yet.</p>' +
        '<span>Find a match and click <strong>Open Trade Chat</strong> to start swapping!</span>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-goto-tab="matches">Find Matches</button>' +
        '</div>';
      return;
    }

    inboxEl.innerHTML = conversations
      .map(function (c) {
        const teamMeta = CONFIG.TEAMS[(c.partner && c.partner.team) || 'none'] || CONFIG.TEAMS.none;
        const activeClass = c.id === activeConvId ? ' active' : '';
        return (
          '<button type="button" class="chat-thread-btn' +
          activeClass +
          '" data-conv-id="' +
          escapeHtml(c.id) +
          '">' +
          '<img src="' +
          escapeHtml(teamMeta.icon) +
          '" alt="" class="thread-team-icon">' +
          '<div class="thread-meta">' +
          '<div class="thread-top">' +
          '<strong>@' +
          escapeHtml(c.partner.username) +
          '</strong>' +
          '<span>' +
          escapeHtml(formatTime(c.last_message_at)) +
          '</span>' +
          '</div>' +
          '<div class="thread-preview">' +
          escapeHtml(c.preview || '') +
          '</div>' +
          '</div>' +
          '</button>'
        );
      })
      .join('');
  }

  function renderMessages() {
    const feedEl = document.getElementById('chat-messages-feed');
    if (!feedEl) return;

    const session = Auth.getSession();
    const uid = session && session.user ? session.user.id : '';

    if (activeMessages.length === 0) {
      feedEl.innerHTML = '<div class="chat-empty-thread">Say hello or send a Swap Proposal below!</div>';
      return;
    }

    feedEl.innerHTML = activeMessages
      .map(function (msg) {
        const isMine = msg.sender_id === uid;
        const timeStr = formatTime(msg.created_at);

        if (msg.msg_type === 'system') {
          return '<div class="msg-system">' + escapeHtml(msg.body) + '</div>';
        }

        if (msg.msg_type === 'friend_code') {
          const fc = msg.payload && msg.payload.friend_code ? Store.formatFriendCode(msg.payload.friend_code) : '';
          const ign = msg.payload && msg.payload.pogo_ign ? msg.payload.pogo_ign : '';
          return (
            '<div class="msg-row ' +
            (isMine ? 'mine' : 'theirs') +
            '">' +
            '<div class="msg-special-card msg-fc-card">' +
            '<div class="special-card-label">Private Pokémon GO Info Shared</div>' +
            (ign ? '<div><strong>PoGO IGN:</strong> ' + escapeHtml(ign) + '</div>' : '') +
            (fc
              ? '<div class="fc-copy-row"><strong>Friend Code:</strong> <code>' +
                escapeHtml(fc) +
                '</code> <button type="button" class="btn btn-ghost btn-xs" data-copy-fc="' +
                escapeHtml(fc.replace(/\s+/g, '')) +
                '">Copy</button></div>'
              : '') +
            '<div class="msg-time">' +
            escapeHtml(timeStr) +
            '</div>' +
            '</div>' +
            '</div>'
          );
        }

        if (msg.msg_type === 'proposal') {
          const p = msg.payload || {};
          const giveItem = Catalog.getByKey(p.give_key);
          const getItem = Catalog.getByKey(p.get_key);
          const status = p.status || 'pending';
          const statusLabel =
            status === 'accepted'
              ? 'Accepted'
              : status === 'declined'
              ? 'Declined'
              : status === 'completed'
              ? 'Trade Completed'
              : 'Pending';

          // Perspective-aware labels: sender gives give_key for get_key
          const leftLabel = isMine ? 'You Offer' : 'They Offer';
          const rightLabel = isMine ? 'You Request' : 'They Request';

          let actionsHtml = '';
          if (status === 'pending' && !isMine) {
            actionsHtml =
              '<div class="proposal-actions">' +
              '<button type="button" class="btn btn-primary btn-xs" data-proposal-id="' +
              escapeHtml(msg.id) +
              '" data-proposal-status="accepted">Accept</button>' +
              '<button type="button" class="btn btn-danger-ghost btn-xs" data-proposal-id="' +
              escapeHtml(msg.id) +
              '" data-proposal-status="declined">Decline</button>' +
              '</div>';
          } else if (status === 'accepted') {
            actionsHtml =
              '<div class="proposal-actions">' +
              '<button type="button" class="btn btn-secondary btn-xs" data-proposal-id="' +
              escapeHtml(msg.id) +
              '" data-proposal-status="completed">Mark Trade Complete</button>' +
              '</div>';
          }

          return (
            '<div class="msg-row ' +
            (isMine ? 'mine' : 'theirs') +
            '">' +
            '<div class="msg-special-card msg-proposal-card">' +
            '<div class="proposal-head">' +
            '<span>Swap Proposal</span>' +
            '<span class="proposal-status status-' +
            escapeHtml(status) +
            '">' +
            escapeHtml(statusLabel) +
            '</span>' +
            '</div>' +
            '<div class="proposal-pair">' +
            '<div class="proposal-mon">' +
            '<img src="' +
            escapeHtml(Catalog.getCardImageInfo(giveItem).src) +
            '" alt="" onerror="this.src=\'assets/ui/ball_ico.png\';">' +
            '<span>' +
            escapeHtml(leftLabel) +
            ': <strong>' +
            escapeHtml(giveItem ? giveItem.n : p.give_key) +
            '</strong></span>' +
            '</div>' +
            '<span class="proposal-swap-icon">&#8644;</span>' +
            '<div class="proposal-mon">' +
            '<img src="' +
            escapeHtml(Catalog.getCardImageInfo(getItem).src) +
            '" alt="" onerror="this.src=\'assets/ui/ball_ico.png\';">' +
            '<span>' +
            escapeHtml(rightLabel) +
            ': <strong>' +
            escapeHtml(getItem ? getItem.n : p.get_key) +
            '</strong></span>' +
            '</div>' +
            '</div>' +
            actionsHtml +
            '<div class="msg-time">' +
            escapeHtml(timeStr) +
            '</div>' +
            '</div>' +
            '</div>'
          );
        }

        return (
          '<div class="msg-row ' +
          (isMine ? 'mine' : 'theirs') +
          '">' +
          '<div class="msg-bubble">' +
          '<div class="msg-text">' +
          escapeHtml(msg.body) +
          '</div>' +
          '<div class="msg-time">' +
          escapeHtml(timeStr) +
          '</div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    feedEl.scrollTop = feedEl.scrollHeight;
  }

  function renderActivePane() {
    const emptyPane = document.getElementById('chat-pane-empty');
    const activePane = document.getElementById('chat-pane-active');
    const conv = getActiveConversation();

    if (!conv) {
      if (emptyPane) emptyPane.classList.remove('hidden');
      if (activePane) activePane.classList.add('hidden');
      return;
    }

    if (emptyPane) emptyPane.classList.add('hidden');
    if (activePane) activePane.classList.remove('hidden');

    const teamMeta = CONFIG.TEAMS[(conv.partner && conv.partner.team) || 'none'] || CONFIG.TEAMS.none;
    const styleLabel = CONFIG.TRADE_STYLES[(conv.partner && conv.partner.trade_style) || 'flexible'] || 'Flexible';

    const iconEl = document.getElementById('chat-partner-icon');
    const nameEl = document.getElementById('chat-partner-name');
    const metaEl = document.getElementById('chat-partner-meta');

    if (iconEl) iconEl.src = teamMeta.icon;
    if (nameEl) nameEl.textContent = '@' + conv.partner.username;
    if (metaEl) {
      metaEl.textContent = (conv.partner.region_city || 'Global / Any') + ' • ' + styleLabel;
    }

    renderMessages();
  }

  async function render() {
    const gate = document.getElementById('chat-auth-gate');
    const workspace = document.getElementById('chat-workspace');
    const gateText = document.getElementById('chat-gate-text');
    const gateBtn = document.getElementById('chat-gate-btn');

    const session = Auth.getSession();

    if (!session || !session.profile) {
      unsubscribeRealtime();
      if (gate) gate.classList.remove('hidden');
      if (workspace) workspace.classList.add('hidden');
      if (gateText && gateBtn) {
        if (!session) {
          gateText.textContent = 'Sign in with Google or Demo Mode to message matched trainers.';
          gateBtn.textContent = 'Sign In / Try Demo Mode';
        } else {
          gateText.textContent = 'Create your unique trade username first to start chatting.';
          gateBtn.textContent = 'Create Trade Handle';
        }
      }
      updateNavBadge(0);
      return;
    }

    if (gate) gate.classList.add('hidden');
    if (workspace) workspace.classList.remove('hidden');

    await loadConversations();
    if (!activeConvId && conversations.length > 0) {
      activeConvId = conversations[0].id;
    }
    if (activeConvId) {
      await loadActiveMessages();
      subscribeRealtime(activeConvId);
    }
    renderInbox();
    renderActivePane();
  }

  async function sendTextMessage(text) {
    const body = String(text || '').trim();
    if (!body || !activeConvId) return;
    const session = Auth.getSession();
    if (!session) return;

    if (Store.getMode() === 'supabase') {
      const client = Store.getSupabaseClient();
      const res = await client.from('messages').insert({
        conversation_id: activeConvId,
        sender_id: session.user.id,
        msg_type: 'text',
        body: body,
        payload: {}
      });
      if (res.error) throw res.error;
      await loadActiveMessages();
      renderMessages();
      return;
    }

    const uid = session.user.id;
    const allDemo = readDemoChats();
    const userChats = allDemo[uid] || [];
    const conv = userChats.find(function (c) { return c.id === activeConvId; });
    if (!conv) return;

    const now = new Date().toISOString();
    conv.messages.push({
      id: 'msg_' + Date.now(),
      sender_id: uid,
      msg_type: 'text',
      body: body,
      payload: {},
      created_at: now
    });
    conv.last_message_at = now;
    writeDemoChats(allDemo);
    await loadConversations();
    await loadActiveMessages();
    renderInbox();
    renderMessages();

    // Simulated friendly reply in Demo Mode
    const convSnapshotId = activeConvId;
    const partner = conv.partner;
    setTimeout(async function () {
      const latestAll = readDemoChats();
      const list = latestAll[uid] || [];
      const targetConv = list.find(function (c) { return c.id === convSnapshotId; });
      if (!targetConv) return;
      const replyTime = new Date().toISOString();
      targetConv.messages.push({
        id: 'msg_reply_' + Date.now(),
        sender_id: partner.id,
        msg_type: 'text',
        body: 'Sounds good! Feel free to send a Swap Proposal or share your Friend Code when ready.',
        payload: {},
        created_at: replyTime
      });
      targetConv.last_message_at = replyTime;
      writeDemoChats(latestAll);
      if (activeConvId === convSnapshotId) {
        await loadConversations();
        await loadActiveMessages();
        renderInbox();
        renderMessages();
      }
    }, 900);
  }

  async function handleShareFriendCode() {
    if (!activeConvId) return;
    const session = Auth.getSession();
    if (!session) return;

    try {
      if (Store.getMode() === 'supabase') {
        const client = Store.getSupabaseClient();
        const res = await client.rpc('share_friend_code', { p_conversation_id: activeConvId });
        if (res.error) throw res.error;
        await loadActiveMessages();
        renderMessages();
        if (PokeSwap.Toast) PokeSwap.Toast('Private Friend Code shared in this chat!', 'success');
        return;
      }

      const priv = session.privateInfo || {};
      if (!priv.friend_code && !priv.pogo_ign) {
        if (PokeSwap.Toast) {
          PokeSwap.Toast('Add your Friend Code or PoGO IGN in Edit Profile & Privacy first!', 'info');
        }
        Auth.openProfileModal(false);
        return;
      }

      const uid = session.user.id;
      const allDemo = readDemoChats();
      const userChats = allDemo[uid] || [];
      const conv = userChats.find(function (c) { return c.id === activeConvId; });
      if (!conv) return;

      const now = new Date().toISOString();
      conv.messages.push({
        id: 'msg_fc_' + Date.now(),
        sender_id: uid,
        msg_type: 'friend_code',
        body: 'Shared private Pokémon GO details',
        payload: { friend_code: priv.friend_code || '', pogo_ign: priv.pogo_ign || '' },
        created_at: now
      });
      conv.last_message_at = now;
      writeDemoChats(allDemo);
      await loadConversations();
      await loadActiveMessages();
      renderInbox();
      renderMessages();
      if (PokeSwap.Toast) PokeSwap.Toast('Private Friend Code shared in this chat!', 'success');
    } catch (err) {
      if (PokeSwap.Toast) PokeSwap.Toast(err.message || 'Could not share Friend Code.', 'error');
    }
  }

  function openProposalModal() {
    const session = Auth.getSession();
    const conv = getActiveConversation();
    if (!session || !conv) return;

    const bucket = Store.getCachedListings(session.user.id);
    const giveSelect = document.getElementById('proposal-give-select');
    const getSelect = document.getElementById('proposal-get-select');

    if (giveSelect) {
      const offerOpts = bucket.offer.map(function (r) {
        return '<option value="' + escapeHtml(r.variant_key) + '">#' + escapeHtml(r.pokedex) + ' ' + escapeHtml(r.pokemon_name) + ' (' + escapeHtml(r.variant_type) + ')</option>';
      });
      giveSelect.innerHTML = offerOpts.length
        ? offerOpts.join('')
        : '<option value="125_1">#0006 Charizard (shiny)</option>';
    }

    if (getSelect) {
      const demoTrainer = Matcher && Matcher.getDemoTrainerById ? Matcher.getDemoTrainerById(conv.partner.id) : null;
      const wantOpts = bucket.want.map(function (r) {
        return '<option value="' + escapeHtml(r.variant_key) + '">#' + escapeHtml(r.pokedex) + ' ' + escapeHtml(r.pokemon_name) + ' (' + escapeHtml(r.variant_type) + ')</option>';
      });
      if (wantOpts.length > 0) {
        getSelect.innerHTML = wantOpts.join('');
      } else if (demoTrainer && demoTrainer.offers.length > 0) {
        getSelect.innerHTML = demoTrainer.offers
          .map(function (r) {
            return '<option value="' + escapeHtml(r.variant_key) + '">#' + escapeHtml(r.pokedex) + ' ' + escapeHtml(r.pokemon_name) + ' (' + escapeHtml(r.variant_type) + ')</option>';
          })
          .join('');
      } else {
        getSelect.innerHTML = '<option value="2605_1">#0384 Rayquaza (shiny)</option>';
      }
    }

    const modal = document.getElementById('proposal-modal');
    if (modal) {
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
    }
  }

  function closeProposalModal() {
    const modal = document.getElementById('proposal-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  async function sendProposal(giveKey, getKey) {
    if (!activeConvId || !giveKey || !getKey) return;
    const session = Auth.getSession();
    if (!session) return;

    const giveItem = Catalog.getByKey(giveKey);
    const getItem = Catalog.getByKey(getKey);
    const summary =
      'Proposed swap: ' +
      (giveItem ? giveItem.n : giveKey) +
      ' ↔ ' +
      (getItem ? getItem.n : getKey);

    if (Store.getMode() === 'supabase') {
      const client = Store.getSupabaseClient();
      const res = await client.from('messages').insert({
        conversation_id: activeConvId,
        sender_id: session.user.id,
        msg_type: 'proposal',
        body: summary,
        payload: { give_key: giveKey, get_key: getKey, status: 'pending' }
      });
      if (res.error) throw res.error;
      await loadActiveMessages();
      renderMessages();
      return;
    }

    const uid = session.user.id;
    const allDemo = readDemoChats();
    const userChats = allDemo[uid] || [];
    const conv = userChats.find(function (c) { return c.id === activeConvId; });
    if (!conv) return;

    const now = new Date().toISOString();
    conv.messages.push({
      id: 'msg_prop_' + Date.now(),
      sender_id: uid,
      msg_type: 'proposal',
      body: summary,
      payload: { give_key: giveKey, get_key: getKey, status: 'accepted' },
      created_at: now
    });
    conv.last_message_at = now;
    writeDemoChats(allDemo);
    await loadConversations();
    await loadActiveMessages();
    renderInbox();
    renderMessages();
  }

  async function updateProposalStatus(msgId, newStatus) {
    const session = Auth.getSession();
    if (!session || !activeConvId) return;

    const target = activeMessages.find(function (m) { return m.id === msgId; });
    if (!target) return;

    const newPayload = Object.assign({}, target.payload || {}, { status: newStatus });

    if (Store.getMode() === 'supabase') {
      const client = Store.getSupabaseClient();
      const res = await client
        .from('messages')
        .update({ payload: newPayload })
        .eq('id', msgId);
      if (res.error) {
        if (PokeSwap.Toast) PokeSwap.Toast(res.error.message, 'error');
        return;
      }
      await loadActiveMessages();
      renderMessages();
    } else {
      const uid = session.user.id;
      const allDemo = readDemoChats();
      const userChats = allDemo[uid] || [];
      const conv = userChats.find(function (c) { return c.id === activeConvId; });
      if (!conv) return;
      conv.messages = conv.messages.map(function (m) {
        if (m.id === msgId) return Object.assign({}, m, { payload: newPayload });
        return m;
      });
      writeDemoChats(allDemo);
      await loadActiveMessages();
      renderMessages();
    }

    if (newStatus === 'completed') {
      if (PokeSwap.Toast) PokeSwap.Toast('Trade marked complete!', 'success');
      if (typeof onListsUpdatedCb === 'function') onListsUpdatedCb();
    }
  }

  async function handleBlockPartner() {
    const conv = getActiveConversation();
    const session = Auth.getSession();
    if (!conv || !session) return;

    if (!global.confirm('Block @' + conv.partner.username + '? You will no longer match or chat with them.')) {
      return;
    }

    if (Store.getMode() === 'supabase') {
      const client = Store.getSupabaseClient();
      await client.from('user_blocks').insert({
        blocker_id: session.user.id,
        blocked_id: conv.partner.id
      });
    } else {
      const uid = session.user.id;
      const allDemo = readDemoChats();
      allDemo[uid] = (allDemo[uid] || []).filter(function (c) {
        return c.id !== activeConvId;
      });
      writeDemoChats(allDemo);
    }

    activeConvId = null;
    if (PokeSwap.Toast) PokeSwap.Toast('Trainer blocked.', 'info');
    await render();
  }

  function bindEvents() {
    const gateBtn = document.getElementById('chat-gate-btn');
    if (gateBtn) {
      gateBtn.addEventListener('click', function () {
        const session = Auth.getSession();
        if (!session) Auth.openSignInModal();
        else Auth.openProfileModal(true);
      });
    }

    const inboxEl = document.getElementById('chat-inbox-list');
    if (inboxEl) {
      inboxEl.addEventListener('click', async function (e) {
        const gotoBtn = e.target.closest('[data-goto-tab]');
        if (gotoBtn && typeof PokeSwap.SwitchTab === 'function') {
          PokeSwap.SwitchTab(gotoBtn.getAttribute('data-goto-tab'));
          return;
        }
        const btn = e.target.closest('button[data-conv-id]');
        if (!btn) return;
        activeConvId = btn.getAttribute('data-conv-id');
        await loadActiveMessages();
        subscribeRealtime(activeConvId);
        renderInbox();
        renderActivePane();
        const ws = document.getElementById('chat-workspace');
        if (ws) ws.classList.add('mobile-in-thread');
      });
    }

    const chatForm = document.getElementById('chat-send-form');
    const chatInput = document.getElementById('chat-message-input');
    if (chatForm && chatInput) {
      chatForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const text = chatInput.value;
        if (!text.trim()) return;
        chatInput.value = '';
        try {
          await sendTextMessage(text);
        } catch (err) {
          if (PokeSwap.Toast) PokeSwap.Toast(err.message || 'Could not send message.', 'error');
        }
      });
    }

    const proposeBtn = document.getElementById('chat-propose-btn');
    if (proposeBtn) proposeBtn.addEventListener('click', openProposalModal);

    const shareFcBtn = document.getElementById('chat-share-fc-btn');
    if (shareFcBtn) shareFcBtn.addEventListener('click', handleShareFriendCode);

    const blockBtn = document.getElementById('chat-block-btn');
    if (blockBtn) blockBtn.addEventListener('click', handleBlockPartner);

    const mobileBackBtn = document.getElementById('chat-mobile-back');
    if (mobileBackBtn) {
      mobileBackBtn.addEventListener('click', function () {
        const ws = document.getElementById('chat-workspace');
        if (ws) ws.classList.remove('mobile-in-thread');
      });
    }

    const propClose = document.getElementById('proposal-modal-close');
    if (propClose) propClose.addEventListener('click', closeProposalModal);

    const propForm = document.getElementById('proposal-form');
    if (propForm) {
      propForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const giveKey = document.getElementById('proposal-give-select').value;
        const getKey = document.getElementById('proposal-get-select').value;
        closeProposalModal();
        try {
          await sendProposal(giveKey, getKey);
        } catch (err) {
          if (PokeSwap.Toast) PokeSwap.Toast(err.message || 'Could not send proposal.', 'error');
        }
      });
    }

    const feedEl = document.getElementById('chat-messages-feed');
    if (feedEl) {
      feedEl.addEventListener('click', function (e) {
        const copyBtn = e.target.closest('button[data-copy-fc]');
        if (copyBtn && global.navigator && global.navigator.clipboard) {
          global.navigator.clipboard.writeText(copyBtn.getAttribute('data-copy-fc'));
          if (PokeSwap.Toast) PokeSwap.Toast('Friend Code copied!', 'success');
          return;
        }
        const propBtn = e.target.closest('button[data-proposal-id]');
        if (propBtn) {
          updateProposalStatus(
            propBtn.getAttribute('data-proposal-id'),
            propBtn.getAttribute('data-proposal-status')
          );
        }
      });
    }
  }

  function init(handlers) {
    const h = handlers || {};
    onListsUpdatedCb = h.onListsUpdated || null;
    bindEvents();
  }

  PokeSwap.Chat = {
    init: init,
    render: render,
    openConversationWith: openConversationWith
  };
})(window);
