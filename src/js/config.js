/**
 * PokéSwap GO — Application Configuration
 *
 * Leave SUPABASE_URL and SUPABASE_ANON_KEY empty to run in Demo Mode
 * (offline localStorage + seeded trainers). Fill both in Part 6 for production.
 */
(function (global) {
  'use strict';

  const PokeSwap = (global.PokeSwap = global.PokeSwap || {});

  PokeSwap.CONFIG = {
    APP_NAME: 'SyncGO',
    SUPABASE_URL: 'https://phsjrdslnlfkpiuepyqs.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_i0zpRtLUGjRSiPIkPZKekg_y8RGBGh_',
    PAGE_SIZE: 60,
    USERNAME_REGEX: /^[a-zA-Z0-9_]{3,20}$/,
    FRIEND_CODE_REGEX: /^\d{12}$/,
    VARIANT_META: {
      normal: { label: 'Normal', badgeClass: 'badge-normal', icon: '' },
      shiny: { label: 'Shiny', badgeClass: 'badge-shiny', icon: 'assets/badges/w_shiny.png' },
      purified: { label: 'Purified', badgeClass: 'badge-purified', icon: 'assets/badges/w_purified.png' },
      shiny_purified: { label: 'Shiny Purified', badgeClass: 'badge-shiny-purified', icon: 'assets/badges/purified.png' },
      dynamax: { label: 'Dynamax', badgeClass: 'badge-dynamax', icon: 'assets/badges/w_dmax.png' },
      shiny_dynamax: { label: 'Shiny Dynamax', badgeClass: 'badge-shiny-dynamax', icon: 'assets/badges/w_dmax.png' },
      gmax: { label: 'Gigantamax', badgeClass: 'badge-gmax', icon: 'assets/badges/w_gmax.png' },
      gmax_shiny: { label: 'Gmax Shiny', badgeClass: 'badge-gmax-shiny', icon: 'assets/badges/w_gmax.png' }
    },
    TEAMS: {
      none: { label: 'No Team / Prefer Not to Say', icon: 'assets/ui/ball_ico.png' },
      mystic: { label: 'Team Mystic', icon: 'assets/badges/mystic.png' },
      valor: { label: 'Team Valor', icon: 'assets/badges/valor.png' },
      instinct: { label: 'Team Instinct', icon: 'assets/badges/instinct.png' }
    },
    TRADE_STYLES: {
      can_fly: 'Can Fly (Can travel to you)',
      cannot_fly: 'Cannot Fly (Local in-person only)',
      flexible: 'Flexible (Local or Event)',
      local_only: 'Cannot Fly (Local in-person only)',
      remote_event: 'Can Fly / Event'
    },
    isSupabaseConfigured: function () {
      return Boolean(this.SUPABASE_URL && this.SUPABASE_ANON_KEY);
    }
  };
})(window);
