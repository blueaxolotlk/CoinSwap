# Coin Swap

Play games, earn **Coins**, level up, unlock achievements, buy cosmetics, trade with
other players, and chat. Built with plain **HTML + CSS + JavaScript** — no frameworks,
no build step.

## Play it

**Play online (nothing to install):**
https://cdn.jsdelivr.net/gh/blueaxolotlk/CoinSwap@main/index.svg

Other CDN links (all always up to date):

| What | Link |
|---|---|
| The app (SVG build) | `https://cdn.jsdelivr.net/gh/blueaxolotlk/CoinSwap@main/index.svg` |
| Plain HTML version | `https://cdn.jsdelivr.net/gh/blueaxolotlk/CoinSwap@main/index.html` |
| Launcher (desktop shortcut) | Download from the [Releases page](https://github.com/blueaxolotlk/CoinSwap/releases/latest) |

The launcher is in the **Releases** section — download `Coin Swap Launcher.html`,
double-click it, and pick your source.

## Host it yourself

1. Download the files (the `CoinSwap` folder in this repo — or use GitHub's
   **Code → Download ZIP** button).
2. Put the folder on any static host (GitHub Pages, Netlify, etc.) — or simply
   **double-click `index.html`** to run it straight from your computer.
3. That's it. No server, no install, no build step.

## Games

All games are served from this same repo/CDN, so they always match the app version.

## Notes

- Accounts and data are stored online (Supabase backend); the app also works offline
  in local mode.
- Every file must stay under **25 MB** — jsDelivr refuses files over 20 MB, so big
  games can't be split onto the CDN and are left out instead.
- See [`supabase/schema/schema.sql`](supabase/schema/schema.sql) if you want to run
  your own backend.
