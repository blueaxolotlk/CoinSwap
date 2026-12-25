// Hand-drawn inline SVG icon set (stroke style, currentColor) + brand logo.
(function () {
  const P = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-3.8-3.8"/>',
    home: '<path d="M3.5 10.5L12 3.5l8.5 7"/><path d="M6 9.5V20h12V9.5"/>',
    games: '<rect x="2.5" y="7" width="19" height="10.5" rx="4"/><path d="M7 12.2h3.4M8.7 10.5v3.4M15.2 11.2h.01M17.8 13.3h.01"/>',
    cart: '<circle cx="9.5" cy="19.5" r="1.4"/><circle cx="16.5" cy="19.5" r="1.4"/><path d="M3.5 4.5h2l2.3 10.6a1 1 0 001 .8h7.9a1 1 0 001-.8l1.6-7.6H6.2"/>',
    store: '<path d="M4.5 9.5L6 4h12l1.5 5.5"/><path d="M5 12.5V20h14v-7.5M9.5 20v-5h5v5"/>',
    backpack: '<rect x="5" y="7.5" width="14" height="13" rx="3"/><path d="M9 7.5V6a3 3 0 016 0v1.5M9.5 13h5"/>',
    trophy: '<path d="M8 21h8M12 17.5V21"/><path d="M7 4h10v5.5a5 5 0 01-10 0V4z"/><path d="M7 6H4.5A2.5 2.5 0 007 11M17 6h2.5A2.5 2.5 0 0117 11"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0111 0"/><path d="M15.5 5.3a3.2 3.2 0 010 5.4M16 13.7a5.5 5.5 0 014.5 5.8"/>',
    chat: '<path d="M20.5 14.5a2.5 2.5 0 01-2.5 2.5H8.5L4 20.5V6a2.5 2.5 0 012.5-2.5H18A2.5 2.5 0 0120.5 6v8.5z"/>',
    chart: '<path d="M5.5 20v-7M11.5 20V5.5M17.5 20v-10"/><path d="M3 20h18"/>',
    bell: '<path d="M17.5 9.5a5.5 5.5 0 10-11 0c0 5.5-2.3 6.5-2.3 6.5h15.6s-2.3-1-2.3-6.5z"/><path d="M10.4 19.5a1.8 1.8 0 003.2 0"/>',
    user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5a7.5 7.5 0 0115 0"/>',
    shield: '<path d="M12 3l7.5 2.8v5.7c0 4.7-3.2 7.6-7.5 8.5-4.3-.9-7.5-3.8-7.5-8.5V5.8L12 3z"/><path d="M9.2 11.8l2 2 3.6-3.9"/>',
    coin: '<circle cx="12" cy="12" r="8.2"/><path d="M9.2 10.2a3.1 3.1 0 015.6 0M9.2 13.8a3.1 3.1 0 005.6 0"/><path d="M12 6.8v1.6M12 15.6v1.6"/>',
    zap: '<path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12l1-8z"/>',
    clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l3 2"/>',
    flame: '<path d="M12 3.5s4.8 4.3 4.8 8.7a4.8 4.8 0 01-9.6 0c0-1.9.9-3.3 1.9-4.3-.1 1.9.7 2.9 1.7 3-.4-2 .1-5 1.2-7.4z"/>',
    gift: '<rect x="4" y="10.5" width="16" height="9.5" rx="2"/><path d="M12 10.5V20M4 10.5h16M12 10.5s-1.2-5.5-4-5.5a2 2 0 000 4M12 10.5s1.2-5.5 4-5.5a2 2 0 010 4"/>',
    logout: '<path d="M9.5 20.5H5.5a2 2 0 01-2-2v-13a2 2 0 012-2h4"/><path d="M15.5 16.5l4-4.5-4-4.5M19.5 12H9.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
    moon: '<path d="M20 14.8A8.2 8.2 0 019.2 4 7.2 7.2 0 1020 14.8z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    send: '<path d="M21 3L10.5 13.5M21 3l-6.5 18-4-8.5L2 8.5 21 3z"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8-4.2-4.1 5.9-.9L12 3.5z"/>',
    sliders: '<path d="M4 8h9M17.5 8H20M4 16h4.5M13 16h7"/><circle cx="15.2" cy="8" r="2"/><circle cx="10.7" cy="16" r="2"/>',
    dot: '<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>',
    funnel: '<path d="M4 5h16l-6.2 7.3V19l-3.6-2v-4.7L4 5z"/>',
    // --- game / item art glyphs ---
    flag: '<path d="M6 21.5V4"/><path d="M6 4.5h11.5L14.8 8l2.7 3.5H6"/>',
    rocket: '<path d="M12 2.5c3 1.8 4.5 5 4.5 8.7v2.3l-2.5 2h-4l-2.5-2v-2.3c0-3.7 1.5-6.9 4.5-8.7z"/><circle cx="12" cy="9.5" r="1.7"/><path d="M9.5 17.7c-.2 1.7-.9 2.9-2 3.8M14.5 17.7c.2 1.7.9 2.9 2 3.8M12 18.5V21"/>',
    crown: '<path d="M4.5 16.5L3 8l5 3.5L12 5l4 6.5L21 8l-1.5 8.5h-15z"/><path d="M5.5 19.5h13"/>',
    frame: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
    tag: '<path d="M20.4 13.2L13 20.6a1.8 1.8 0 01-2.6 0l-7-7V4h9.6a1.8 1.8 0 011.3.5l6.1 6.1a1.8 1.8 0 010 2.6z"/><circle cx="8.2" cy="8.2" r="1.5"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/><circle cx="12" cy="15" r="1.2" fill="currentColor" stroke="none"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17l4.5-4 3.5 3 3-2.5 4.5 3.7"/>',
    droplet: '<path d="M12 3s6 6.4 6 10.3a6 6 0 11-12 0C6 9.4 12 3 12 3z"/>',
    sparkles: '<path d="M12 4l1.5 4 4 1.5-4 1.5L12 15l-1.5-4-4-1.5 4-1.5L12 4z"/><path d="M18.5 14.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z"/>',
    ghost: '<path d="M12 3.5A6.5 6.5 0 0118.5 10v10l-2.2-1.7-2.1 1.7-2.2-1.7-2.2 1.7-2.1-1.7L3.5 20V10A6.5 6.5 0 0112 3.5z"/><circle cx="9.7" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.3" cy="10.5" r="1" fill="currentColor" stroke="none"/>',
    target: '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
    ball: '<circle cx="12" cy="12" r="8.2"/><path d="M12 3.8v16.4M4.4 9.3c5 2.1 10.2 2.1 15.2 0M4.4 14.7c5-2.1 10.2-2.1 15.2 0"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.8" cy="8.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="8.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="8.8" cy="15.2" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="15.2" r="1.1" fill="currentColor" stroke="none"/>',
  };

  window.icon = function (name, size = 18) {
    const body = P[name] || P.dot;
    return '<svg class="ic" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      body + '</svg>';
  };
  window.ICONS = P;

  // ---------- brand logo: gold coin with swap arrows ----------
  const LOGO_INNER =
    '<defs><linearGradient id="lgg" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">' +
    '<stop stop-color="#ffe08a"/><stop offset=".45" stop-color="#f2b63c"/><stop offset="1" stop-color="#b97b0c"/></linearGradient></defs>' +
    '<circle cx="32" cy="32" r="29" fill="url(#lgg)"/>' +
    '<circle cx="32" cy="32" r="28" stroke="#7c5508" stroke-opacity=".5" stroke-width="2"/>' +
    '<circle cx="32" cy="32" r="23" stroke="#fff" stroke-opacity=".4" stroke-width="1.5" stroke-dasharray="2.5 4.4"/>' +
    '<path d="M21 25.5h18m0 0-5.5-5.5M39 25.5l-5.5 5.5" stroke="#6b4a06" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M43 38.5H25m0 0 5.5-5.5M25 38.5l5.5 5.5" stroke="#6b4a06" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M50 8.5l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1 1-2.6z" fill="#fff" opacity=".9"/>';

  window.logoMark = function (size = 40) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 64 64" fill="none" aria-hidden="true">' + LOGO_INNER + '</svg>';
  };

  // ---------- generated cover art for games ----------
  const ART_PALETTE = { flag: 'amber', rocket: 'blue', ghost: 'mint', dice: 'mint', ball: 'blue', target: 'amber' };
  // official-style logo marks per game (local SVG — no external requests)
  const GAME_LOGOS = {
    'g-2048': '<svg viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="10" fill="#edc22e"/><text x="32" y="42" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" font-weight="800" fill="#776e65">2048</text></svg>',
    'g-cookie': '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="#d9a156"/><circle cx="24" cy="24" r="4" fill="#7c5a2d"/><circle cx="40" cy="30" r="3.4" fill="#7c5a2d"/><circle cx="30" cy="42" r="3.8" fill="#7c5a2d"/><circle cx="44" cy="44" r="2.6" fill="#7c5a2d"/></svg>',
    'g-doodle': '<svg viewBox="0 0 64 64"><circle cx="32" cy="34" r="16" fill="#7ed957"/><circle cx="26" cy="30" r="2.6" fill="#fff"/><circle cx="38" cy="30" r="2.6" fill="#fff"/><path d="M12 30c-4-2-6-8-2-12 3 2 6 4 8 8M52 30c4-2 6-8 2-12-3 2-6 4-8 8" fill="#5cb842"/><path d="M28 50l4-6 4 6" stroke="#5cb842" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
    'g-drivemad': '<svg viewBox="0 0 64 64"><rect x="6" y="30" width="52" height="18" rx="8" fill="#e8493f"/><rect x="14" y="18" width="24" height="14" rx="5" fill="#26272b"/><circle cx="20" cy="50" r="7" fill="#26272b"/><circle cx="44" cy="50" r="7" fill="#26272b"/><circle cx="20" cy="50" r="2.8" fill="#9aa0a8"/><circle cx="44" cy="50" r="2.8" fill="#9aa0a8"/></svg>',
    'g-flappy': '<svg viewBox="0 0 64 64"><circle cx="30" cy="32" r="17" fill="#f7d51d"/><circle cx="36" cy="26" r="3" fill="#fff"/><circle cx="37" cy="26" r="1.4" fill="#26272b"/><path d="M44 30l8 2-8 4z" fill="#f66733"/><path d="M18 34c-5-1-9-5-9-9 4 0 8 2 11 5" fill="#e8b60c"/></svg>',
    'g-idlebreak': '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="17" fill="#e74c3c"/><circle cx="32" cy="32" r="11" fill="#f8f4ec"/><circle cx="32" cy="32" r="5" fill="#e74c3c"/></svg>',
    'g-ngon': '<svg viewBox="0 0 64 64"><polygon points="32,6 57,50 7,50" fill="none" stroke="#7ed957" stroke-width="5"/><circle cx="32" cy="38" r="7" fill="#7ed957"/></svg>',
    'g-paperio': '<svg viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="8" fill="#2b6cd4"/><path d="M14 44V20c0-3 2-6 6-6h18" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round"/></svg>',
    'g-retrobowl': '<svg viewBox="0 0 64 64"><ellipse cx="32" cy="32" rx="24" ry="16" transform="rotate(-30 32 32)" fill="#8b5a2b"/><path d="M22 42l20-20M26 26l4 4M34 18l4 4M18 34l4 4" stroke="#fff" stroke-width="2.4"/></svg>',
    'g-spacebar': '<svg viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="12" fill="#1f2630"/><rect x="8" y="26" width="48" height="16" rx="5" fill="#5a6d8a"/><rect x="11" y="28" width="42" height="8" rx="3" fill="#8fa3c0"/><path d="M16 14l4-6 4 6M44 14l-4-6-4 6" stroke="#8fa3c0" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  };
  window.gameCover = function (g) {
    const art = g.art || 'games';
    const pal = ART_PALETTE[art] || 'slate';
    const img = (window.GAME_IMAGES || {})[g.id];
    const logo = GAME_LOGOS[g.id];
    if (img) {
      return '<div class="game-thumb cover cover-' + pal + ' cover-official">' +
        '<img class="cover-img" src="' + img + '" alt="" draggable="false">' +
        '</div>';
    }
    const mark = logo
      ? '<div class="cover-glyph game-logo">' + logo + '</div>'
      : '<div class="cover-glyph">' + icon(art, 52) + '</div>';
    return '<div class="game-thumb cover cover-' + pal + '">' +
      '<div class="cover-dots"></div>' +
      '<div class="cover-watermark">' + (logo || icon(art, 130)) + '</div>' +
      mark +
      '</div>';
  };

  // ---------- generated art for shop items / achievements ----------
  const CAT_ICON = {
    cosmetic: 'crown', hat: 'crown', border: 'frame', frame: 'frame',
    title: 'tag', background: 'image', avatar: 'user', effect: 'sparkles',
    'chat color': 'droplet', theme: 'droplet', collectible: 'star', gift: 'gift',
  };
  window.itemArt = function (item) {
    const ic = CAT_ICON[(item.category || '').toLowerCase()] || item.icon || 'gift';
    return '<div class="item-thumb thumb-' + (item.rarity || 'common') + '">' +
      '<div class="cover-dots"></div>' + icon(ic, 34) + '</div>';
  };
  window.achArt = function (done, rarity) {
    return '<div class="item-thumb thumb-' + (rarity || 'common') + (done ? '' : ' thumb-locked') + '">' +
      '<div class="cover-dots"></div>' + icon(done ? 'trophy' : 'lock', 34) + '</div>';
  };
})();
