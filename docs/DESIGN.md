# PokéSwap GO — Architecture, Database, Matching Engine & UI/UX Design

> **Status:** Draft for Review  
> **Target Stack:** Static HTML5 / CSS3 / Vanilla ES Modules + Supabase (Google OAuth, PostgreSQL, Row-Level Security, RPC Matching Engine, Realtime Chat) + Offline Demo Mode Fallback  
> **Local Assets Ready:** `data/variants.js` (4,222 Pokémon GO variants), `all_pokemon_variants/composited_cards/`, `badges_and_filters/`, `site_and_css_icons/`, `type_icons/`

---

## 1. Product Goal & Core User Journey

**PokéSwap GO** helps Pokémon GO trainers find the best possible trade partners safely and effortlessly:

1. **Google Sign-In + Unique Site Username (Privacy-First):**
   - Players sign in with Google OAuth (or explore immediately in **Demo Mode**).
   - On first login, they create a **unique site handle** (e.g., `@KantoCollector99`), explicitly prompted to choose a name **different from their Pokémon GO In-Game Name (IGN)** to protect account privacy.
   - Optional profile preferences: City/Region, Trade Style (`Local In-Person`, `Remote / Event`, `Flexible`), and default Match Mode.
2. **Build Dual Trade Lists (`Wanted` & `Can Offer`):**
   - Fast search & variant filtering across all **4,222 Pokémon GO variants** in `data/variants.js` (`normal`: 1,493, `shiny`: 1,414, `purified`: 483, `shiny_purified`: 483, `dynamax`: 157, `shiny_dynamax`: 154, `gmax`: 19, `gmax_shiny`: 19).
   - Players add Pokémon to:
     - **Wanted List** (Pokémon I'm looking for)
     - **Offer List** (Pokémon I can trade away)
   - Optional Pokémon GO metadata per entry (never forced): `Registered in Pokédex?`, `Seeking/Offering Lucky`, `Legacy/Special Move`, `Notes` (e.g., *"2018 guaranteed lucky"* or *"Have 3 spares"*).
3. **Player-Controlled Matching Engine:**
   - Compares every trainer's **Wanted** list against every other trainer's **Offer** list.
   - Lets **each player choose** how strict or open their matches are (see Section 2).
   - Ranks and displays clear side-by-side swap previews: **What You Get** ↔ **What You Give**.
4. **Real-Time Trade Chat & Deal Room:**
   - Matched trainers open a private 1-on-1 real-time chat.
   - Inside chat, trainers can:
     - View the pinned **Matching Pokémon Summary** between them.
     - Send structured **Swap Proposals** (pick exact Pokémon A ↔ Pokémon B).
     - **Share Friend Code / IGN privately** via an explicit opt-in button (never shown publicly on match cards).
     - **Mark Trade Complete**, optionally removing traded items from their active lists.

---

## 2. Matching Philosophy: Player-Controlled vs. Fixed Rules

We considered three approaches to matching and recommend **giving the player direct control** via clean toggles on top of a fast, zero-friction default:

| Approach | How It Works | Pros | Cons |
| :--- | :--- | :--- | :--- |
| **1. Smart 2-Way Mutual + 1-Way + PoGO Filters** | Prioritizes mutual swaps (`A wants B's offer` AND `B wants A's offer`), optionally shows 1-way matches, and lets users filter by City/Region, Registered/Stardust, and Lucky tags. | Mirrors real Pokémon GO trading rules (100m proximity, Stardust cost for unregistered shinies/legendaries); avoids wasted chats. | Feels complex if extra fields are mandatory. |
| **2. Strict 2-Way Mutual Only** | Only shows trainers where both sides have at least one Pokémon the other wants. | Zero spam, 100% actionable matches, prevents one-sided "begging" messages. | Hides potential deals if a trainer forgot to list something they'd still accept, or has a short list. |
| **3. Simple Pokémon-Only Matching** | Matches purely on `variant_key` (`Wanted` ↔ `Offer`) with no location, stardust, or friendship fields. | Fastest onboarding (10 seconds to first match); works well for global/event coordination. | Players may chat only to find they live on different continents or lack 1,000,000 Stardust. |

### Recommended Hybrid Design ("Simple by Default, Powerful by Choice")
1. **Adding Pokémon is always 1-click (Option 3 simplicity):** No mandatory forms—just click a Pokémon card to add to `Wanted` or `Can Offer`. PoGO tags (`Registered`, `Lucky`, `Note`) are optional chips.
2. **Match Mode Toggle is controlled by the player:**
   - **Strict Mutual Swaps (Default):** Shows only 2-way matches (`You have what they want` AND `They have what you want`).
   - **Open / Include 1-Way Matches:** Toggleable with one click to also see *"They offer what you want"* or *"They want what you offer"*—clearly badged so both users know it's a negotiation.
3. **Optional Location & PoGO Filters:**
   - Players can leave location blank (**Global / Any**) or set a **City / Region** and filter matches by `Same City/Region` or `Any`.
   - Players control if/when to reveal their **12-digit Friend Code** or **PoGO IGN** inside a private chat.

---

## 3. System Architecture

Because the workspace uses static web assets without a Node/bundler toolchain, the app is designed as a clean **zero-build ES Module frontend** backed by **Supabase**, with an automatic **Demo Mode** fallback when Supabase keys are not yet configured.

```
┌──────────────────────────────────────────────────────────────────────┐
│                        Browser (Static Frontend)                     │
│  index.html + css/styles.css + data/variants.js (4,222 variants)     │
│                                                                      │
│  js/                                                                 │
│  ├── config.js          (Supabase URL/Key + Demo Mode auto-detect)   │
│  ├── catalog.js         (Fast search, filters, asset fallback)       │
│  ├── auth.js            (Google OAuth, unique handle onboarding)     │
│  ├── store.js           (Unified API: Supabase OR localStorage Demo) │
│  ├── matcher.js         (Client fallback matching + scoring)         │
│  ├── chat.js            (Realtime chat + trade proposals + FC share) │
│  └── app.js             (UI router, state, rendering)                │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS / WSS (supabase-js v2 CDN)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                           Supabase Backend                           │
│                                                                      │
│  1. Auth: Google OAuth -> auth.users                                 │
│  2. Postgres + RLS:                                                  │
│     - profiles (unique username, region, preferences)                │
│     - private_trainer_info (friend_code, pogo_ign - owner-only RLS)  │
│     - trade_listings (user_id, list_type, variant_key, metadata)     │
│     - conversations + messages + trade_proposals                     │
│  3. RPC Functions:                                                   │
│     - find_trade_matches(mode, region_filter, ...)                   │
│     - get_or_create_conversation(other_user_id)                      │
│     - share_friend_code(conversation_id)                             │
│  4. Realtime: Postgres Changes subscription on `messages`              │
└──────────────────────────────────────────────────────────────────────┘
```

### Demo Mode Fallback (Built-In)
When `SUPABASE_URL` / `SUPABASE_ANON_KEY` in `js/config.js` are left blank (or when the user clicks **"Try Demo Mode"**):
- Signs in as a local demo Google user persisted in `localStorage`.
- Seeds **8 realistic sample trainers** with diverse `Wanted` and `Offer` lists (e.g., Shiny Legendaries, Dynamax/Gigantamax starters, costumed Pikachus, regional/purified variants) so the user can immediately test:
  - Creating a unique username
  - Building Wanted/Offer lists
  - Switching between Strict 2-Way and 1-Way matching
  - Chatting with simulated instant replies & trade proposals

---

## 4. Database Schema (`supabase/schema.sql`)

### 4.1 `profiles` (Public Trainer Profile)
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `uuid` | PK, references `auth.users(id) ON DELETE CASCADE` |
| `username` | `text` | `UNIQUE NOT NULL`, regex `^[a-zA-Z0-9_]{3,20}$` (case-insensitive unique index on `lower(username)`). Must differ from PoGO IGN. |
| `avatar_url` | `text` | Optional (from Google or chosen team badge: `instinct`, `mystic`, `valor`) |
| `team` | `text` | `'mystic' \| 'valor' \| 'instinct' \| 'none'` |
| `region_city` | `text` | Optional free-text / normalized city+country (e.g. `"Mumbai, IN"`) |
| `trade_style` | `text` | `'local_only' \| 'remote_event' \| 'flexible'` (default `'flexible'`) |
| `default_match_mode` | `text` | `'mutual_only' \| 'include_oneway'` (default `'mutual_only'`) |
| `last_active_at` | `timestamptz` | Updated on login / listing edit |
| `created_at` | `timestamptz` | `DEFAULT now()` |

### 4.2 `private_trainer_info` (Strictly Protected Contact Info)
Kept in a separate table so public `SELECT` queries on `profiles` can **never** leak a player's Friend Code or PoGO IGN:
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `user_id` | `uuid` | PK, references `profiles(id) ON DELETE CASCADE` |
| `pogo_ign` | `text` | Optional; validated to **not** equal `profiles.username` |
| `friend_code` | `text` | Optional 12-digit PoGO Friend Code (`^\d{12}$`) |
| `updated_at` | `timestamptz` | `DEFAULT now()` |

*Sharing flow:* When a user clicks **"Share Friend Code"** inside a chat, an RPC (`share_friend_code(conversation_id)`) reads their own `private_trainer_info` and posts a `friend_code_share` message visible only to the two participants of that conversation.

### 4.3 `trade_listings` (Wanted & Can Offer Items)
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `uuid` | PK `DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL`, FK -> `profiles(id) ON DELETE CASCADE` |
| `list_type` | `text` | `NOT NULL CHECK (list_type IN ('want', 'offer'))` |
| `variant_key` | `text` | `NOT NULL` (matches `k` in `data/variants.js`, e.g. `'81_1'`) |
| `pokedex` | `text` | `NOT NULL` (e.g. `'0001'`) |
| `variant_type` | `text` | `NOT NULL` (`'normal'`, `'shiny'`, `'purified'`, `'shiny_purified'`, `'dynamax'`, `'shiny_dynamax'`, `'gmax'`, `'gmax_shiny'`) |
| `pokemon_name` | `text` | `NOT NULL` (cached display name `n`) |
| `is_registered` | `boolean` | Nullable (`true` = registered, `false` = unregistered/1M dust, `null` = unspecified) |
| `wants_lucky` | `boolean` | `DEFAULT false` (lucky trade / 2016–2019 guaranteed) |
| `note` | `text` | Optional short note (`<= 120 chars`) |
| `is_active` | `boolean` | `DEFAULT true` |
| `created_at` | `timestamptz` | `DEFAULT now()` |

**Indexes & Constraints:**
- `UNIQUE (user_id, list_type, variant_key)` — prevents duplicate listings for the same Pokémon variant on the same list.
- `INDEX idx_listings_lookup ON trade_listings (list_type, variant_key) WHERE is_active = true` — makes matching lookups near-instant.

### 4.4 `conversations` & `messages` (1-on-1 Trade Chat)
| Table | Columns | Notes |
| :--- | :--- | :--- |
| `conversations` | `id (uuid PK)`, `user_low (uuid FK)`, `user_high (uuid FK)`, `created_at`, `last_message_at` | `CHECK (user_low < user_high)` + `UNIQUE (user_low, user_high)` ensures one canonical thread per trainer pair. |
| `messages` | `id (uuid PK)`, `conversation_id (uuid FK)`, `sender_id (uuid FK)`, `msg_type ('text' \| 'proposal' \| 'friend_code' \| 'system')`, `body (text)`, `payload (jsonb)`, `created_at`, `read_at` | Realtime enabled on `INSERT`. `payload` holds structured swap details (`give_variant`, `get_variant`, `proposal_status`). |

### 4.5 `user_blocks` (Safety)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `blocker_id` | `uuid` | FK -> `profiles(id)` |
| `blocked_id` | `uuid` | FK -> `profiles(id)` |
| `created_at` | `timestamptz` | Excluded automatically from `find_trade_matches` and blocked from sending messages. |

### 4.6 Row-Level Security (RLS) Summary
- `profiles`: Anyone authenticated can `SELECT`; users can `INSERT`/`UPDATE` only where `auth.uid() = id`.
- `private_trainer_info`: Only `auth.uid() = user_id` can `SELECT`/`INSERT`/`UPDATE`.
- `trade_listings`: Anyone authenticated can `SELECT` where `is_active = true`; users can `INSERT`/`UPDATE`/`DELETE` only where `auth.uid() = user_id`.
- `conversations`: Only `auth.uid() IN (user_low, user_high)` can `SELECT`/`INSERT`.
- `messages`: Only participants of the parent `conversation_id` can `SELECT`/`INSERT` (and `sender_id = auth.uid()` on `INSERT`), and cannot insert if blocked.

---

## 5. Matching Engine Specification

Implemented as a PostgreSQL RPC `find_trade_matches(...)` (with an identical client-side JS implementation for Demo Mode).

### How a Match Between Me (`U`) and Candidate (`C`) is Computed
1. **They Offer What I Want (`get_matches`):**
   - `U.want ∩ C.offer` (matching on `variant_key`, e.g., both `81_1` Shiny Bulbasaur).
2. **I Offer What They Want (`give_matches`):**
   - `U.offer ∩ C.want` (matching on `variant_key`).
3. **Classification:**
   - **Mutual 2-Way Match (`match_tier = 'mutual'`):** `|get_matches| >= 1` AND `|give_matches| >= 1`.
   - **1-Way Incoming (`match_tier = 'they_have'`):** `|get_matches| >= 1` AND `|give_matches| = 0`.
   - **1-Way Outgoing (`match_tier = 'they_want'`):** `|get_matches| = 0` AND `|give_matches| >= 1`.
4. **Player-Controlled Filtering:**
   - If `p_mode = 'mutual_only'`, return only `match_tier = 'mutual'`.
   - If `p_mode = 'include_oneway'`, return `'mutual'` first, then `'they_have'` and `'they_want'`.
   - Optional filters: `p_region` (substring/city match), `p_trade_style`, `p_lucky_only`, `p_pokemon_query` (filter matches involving a specific Pokémon name).
5. **Match Score & Ranking Formula:**
   $$\text{score} = (\text{is\_mutual} \times 1000) + (\min(|get|, |give|) \times 100) + ((|get| + |give|) \times 10) + \text{region\_bonus} + \text{recency\_bonus}$$
   - Guarantees **2-way balanced swaps** always appear at the top, followed by rich multi-pair matches, same-region trainers, and recently active trainers.

### Variant Asset Handling
- Card image path: `all_pokemon_variants/composited_cards/<f>` (where `f` comes from `window.POKE_VARIANTS`).
- Note: 4 entries in `data/variants.js` have `f: ""` (missing composited shiny sprite for 4 Pikachu hats). The catalog helper will gracefully fall back to the normal variant image + a `Shiny` badge overlay (`badges_and_filters/shiny.png`) so no broken image icons ever appear.

---

## 6. UI / UX Design & Screens

### Visual Direction
- **Theme:** Sleek dark Pokédex UI (`#0b1120` deep slate canvas, `#131c31` elevated cards, crisp borders, glowing rarity accents: gold for Shiny, cyan/purple for Purified, crimson-magenta for Dynamax/Gigantamax).
- **Existing Assets Reused:**
  - Brand logo & favicon: `site_and_css_icons/logo.png`, `site_and_css_icons/site_icon.png`, `site_and_css_icons/ball_ico.png`
  - Team badges: `badges_and_filters/instinct.png`, `mystic.png`, `valor.png`
  - Filter & status badges: `badges_and_filters/w_shiny.png`, `w_purified.png`, `w_dmax.png`, `w_gmax.png`, `w_legendary.png`, `w_event.png`, `w_pikachu.png`
  - Composited cards: `all_pokemon_variants/composited_cards/<f>` (4,222 cards, lazy-loaded!)

### Screen Layout (4 Core Views + Onboarding Modal)

1. **Landing / Sign-In & Unique Username Onboarding**
   - Clean hero explaining the 3-step loop: *1. Create Trade Handle → 2. Add Wanted & Offer Pokémon → 3. Match & Chat*.
   - **Continue with Google** button + **Try Demo Mode** button.
   - **First-Time Username Setup Modal:**
     - Real-time availability check (`@handle`).
     - Explicit safety notice: *"Pick a unique username that is DIFFERENT from your Pokémon GO In-Game Name."*
     - Optional Team selector (`Mystic`, `Valor`, `Instinct`), City/Region, and Trade Style.

2. **My Trade Lists (`Wanted` & `Can Offer`)**
   - **Split or Tabbed Workspace:**
     - Top stats bar: `X Wanted` • `Y Can Offer` • `Z Active Matches`.
     - **Pokémon Variant Picker:** Search by name or Pokédex # (`#0001`–`#1025`), quick filter chips (`All`, `Normal`, `Shiny`, `Purified`, `Dynamax`, `Gigantamax`, `Costumes/Events`) using icons from `badges_and_filters/`.
     - Each search result card has two one-click buttons: **`+ Want`** and **`+ Offer`** (preventing obvious conflicts or highlighting if already added).
     - Clicking a listed item opens an optional quick popover for PoGO tags (`Registered / Unregistered`, `Lucky`, `Short Note`).

3. **Match Engine (`Find Traders`)**
   - **Player Control Bar at Top:**
     - Segmented Toggle: `Mutual Swaps Only` vs `Include 1-Way Matches`
     - Optional Filters: `City/Region`, `Pokémon Name`, `Lucky Only`, `Trade Style`
   - **Match Cards:**
     - Header: `@username`, Team badge, City/Region (if set), Trade Style pill, and Match Badge (`★ 2-Way Mutual Match` or `1-Way Offer`).
     - Body: Side-by-side grid:
       - **Left (`You Receive`):** Pokémon from their Offer list that you Want.
       - **Right (`You Give`):** Pokémon from your Offer list that they Want.
     - Footer: **`Open Trade Chat`** button.

4. **Real-Time Trade Chat (`Chats`)**
   - Two-pane layout (Conversation list on left, Active Chat on right; stacked on mobile).
   - **Pinned Swap Header:** Always shows what you and the partner match on.
   - **Chat Actions Bar:**
     - **`Propose Swap`**: Pick 1 from your Offer + 1 from theirs → sends an interactive swap card (`Accept` / `Decline` / `Mark Traded`).
     - **`Share Friend Code`**: Sends your private Friend Code & optional IGN into this chat only.
     - **`Block / Report`**: Safety action.

---

## 7. Planned Project File Structure

```
pokemon/
├── index.html                  # App shell, navigation, views, modals
├── css/
│   └── styles.css              # Dark Pokédex theme, responsive grids, chat UI
├── data/
│   └── variants.js             # Existing 4,222 variants (window.POKE_VARIANTS)
├── docs/
│   ├── DESIGN.md               # This design specification
│   └── SUPABASE_SETUP.md       # Step-by-step Google OAuth & Supabase setup guide
├── js/
│   ├── config.js               # Supabase URL/anon key + Demo Mode switch
│   ├── catalog.js              # Search/filter over POKE_VARIANTS + image fallbacks
│   ├── auth.js                 # Google OAuth + unique username onboarding
│   ├── store.js                # Data layer (Supabase + localStorage Demo adapter)
│   ├── matcher.js              # Matching engine (RPC call + local Demo engine)
│   ├── chat.js                 # Realtime messaging, swap proposals, FC sharing
│   └── app.js                  # UI rendering, tabs, events, state management
└── supabase/
    └── schema.sql              # Tables, indexes, RLS policies, RPCs, Realtime setup
```

---

## 8. Review Checklist Before Implementation

Once you approve this design (or tell me any tweaks you want), I will build:
1. `supabase/schema.sql` — complete Postgres schema, RLS policies, `find_trade_matches` RPC, `share_friend_code` RPC, and Realtime publication.
2. `docs/SUPABASE_SETUP.md` — concise guide to paste your Supabase project keys & enable Google OAuth.
3. Full frontend (`index.html`, `css/styles.css`, `js/*`) wired to both Supabase and an immediately playable **Demo Mode**.
