-- PokéSwap GO — Full Supabase PostgreSQL Schema
-- Applied to Supabase project: phsjrdslnlfkpiuepyqs

-- 1. Public Trainer Profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  team text NOT NULL DEFAULT 'none' CHECK (team IN ('none', 'mystic', 'valor', 'instinct')),
  region_city text NOT NULL DEFAULT '' CHECK (char_length(region_city) <= 60),
  trade_style text NOT NULL DEFAULT 'flexible' CHECK (trade_style IN ('can_fly', 'cannot_fly', 'flexible', 'local_only', 'remote_event')),
  default_match_mode text NOT NULL DEFAULT 'mutual_only' CHECK (default_match_mode IN ('mutual_only', 'include_oneway')),
  avatar_url text NOT NULL DEFAULT '',
  last_active_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT username_format CHECK (username ~ '^[a-zA-Z0-9_]{3,20}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower ON public.profiles (lower(username));

-- 2. Strictly Private Pokémon GO Details (Owner-only RLS)
CREATE TABLE IF NOT EXISTS public.private_trainer_info (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  pogo_ign text NOT NULL DEFAULT '' CHECK (char_length(pogo_ign) <= 30),
  friend_code text NOT NULL DEFAULT '' CHECK (friend_code = '' OR friend_code ~ '^\d{12}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Wanted & Can Offer Trade Listings
CREATE TABLE IF NOT EXISTS public.trade_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  list_type text NOT NULL CHECK (list_type IN ('want', 'offer')),
  variant_key text NOT NULL,
  pokedex text NOT NULL,
  variant_type text NOT NULL,
  pokemon_name text NOT NULL,
  is_registered boolean,
  wants_lucky boolean NOT NULL DEFAULT false,
  has_legacy_move boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 120),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, list_type, variant_key)
);

CREATE INDEX IF NOT EXISTS idx_trade_listings_lookup ON public.trade_listings (list_type, variant_key) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_trade_listings_user ON public.trade_listings (user_id, list_type);

-- 4. User Blocks
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON public.user_blocks (blocked_id);

-- 5. 1-on-1 Conversations
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_low uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_high uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_low < user_high),
  UNIQUE (user_low, user_high)
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_low ON public.conversations (user_low, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_user_high ON public.conversations (user_high, last_message_at DESC);

-- 6. Chat Messages & Structured Swap Proposals
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  msg_type text NOT NULL DEFAULT 'text' CHECK (msg_type IN ('text', 'proposal', 'friend_code', 'system')),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 1000),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON public.messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON public.messages (sender_id);

CREATE OR REPLACE FUNCTION public.touch_conversation_timestamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.conversations
  SET last_message_at = now()
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_touch_conversation ON public.messages;
CREATE TRIGGER trg_messages_touch_conversation
AFTER INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.touch_conversation_timestamp();

-- Grants & RLS
REVOKE ALL ON public.profiles, public.private_trainer_info, public.trade_listings, public.user_blocks, public.conversations, public.messages FROM anon, public;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.private_trainer_info TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trade_listings TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.messages TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_trainer_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Authenticated users can view trainer profiles" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);

CREATE POLICY "Users can view own private info" ON public.private_trainer_info FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users can insert own private info" ON public.private_trainer_info FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can update own private info" ON public.private_trainer_info FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Authenticated users can view active listings or own" ON public.trade_listings FOR SELECT TO authenticated USING (is_active = true OR (select auth.uid()) = user_id);
CREATE POLICY "Users can insert own listings" ON public.trade_listings FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can update own listings" ON public.trade_listings FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users can delete own listings" ON public.trade_listings FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

CREATE POLICY "Users can view own blocks" ON public.user_blocks FOR SELECT TO authenticated USING ((select auth.uid()) = blocker_id);
CREATE POLICY "Users can insert own blocks" ON public.user_blocks FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = blocker_id);
CREATE POLICY "Users can delete own blocks" ON public.user_blocks FOR DELETE TO authenticated USING ((select auth.uid()) = blocker_id);

CREATE POLICY "Participants can view conversations" ON public.conversations FOR SELECT TO authenticated USING ((select auth.uid()) IN (user_low, user_high));
CREATE POLICY "Participants can create conversations" ON public.conversations FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) IN (user_low, user_high) AND user_low < user_high);
CREATE POLICY "Participants can update conversation timestamp" ON public.conversations FOR UPDATE TO authenticated USING ((select auth.uid()) IN (user_low, user_high)) WITH CHECK ((select auth.uid()) IN (user_low, user_high));

CREATE POLICY "Participants can view messages" ON public.messages FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND (select auth.uid()) IN (c.user_low, c.user_high)));
CREATE POLICY "Participants can send messages when unblocked" ON public.messages FOR INSERT TO authenticated WITH CHECK (
  sender_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = conversation_id
      AND (select auth.uid()) IN (c.user_low, c.user_high)
      AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks b
        WHERE (b.blocker_id = c.user_low AND b.blocked_id = c.user_high)
           OR (b.blocker_id = c.user_high AND b.blocked_id = c.user_low)
      )
  )
);
CREATE POLICY "Participants can update proposal messages" ON public.messages FOR UPDATE TO authenticated USING (msg_type = 'proposal' AND EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND (select auth.uid()) IN (c.user_low, c.user_high))) WITH CHECK (msg_type = 'proposal' AND EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND (select auth.uid()) IN (c.user_low, c.user_high)));

-- RPCs (see matching_leaderboard_and_chat_rpcs migration for full definitions)
-- is_username_available(p_username text)
-- get_most_wanted_leaderboard(p_limit integer)
-- find_trade_matches(p_mode text, p_region text, p_trade_style text, p_lucky_only boolean)
-- get_or_create_conversation(p_partner_id uuid)
-- share_friend_code(p_conversation_id uuid)
