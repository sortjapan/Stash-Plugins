# CRT Filter (Stash plugin)

Puts a CRT look over the whole Stash UI: bloom/glow, scanlines, RGB phosphor
mask, vignette, flicker and a slow rolling bar. The overlay ignores the mouse,
so everything stays clickable.

## Build

    npm install
    npm run build        # -> dist/

## Install

Copy `dist/` (the .yml, .js and .css) into e.g. `~/.stash/plugins/crt-filter/`,
then Settings -> Plugins -> Reload plugins, and hard-refresh the browser.

## Use

- "CRT" button in the main menu: opens the settings panel (sliders, presets).
- Ctrl+Alt+C: toggle the filter on/off.
- Settings are remembered in localStorage.
- Fullscreen: by default the filter dissolves (fades out over ~1.8 s) when a
  fullscreen player or slideshow opens, and fades back in when you leave it.
  Untick "Dissolve in fullscreen" in the panel to keep the filter on there instead.
  While dissolved the overlay is removed from rendering, so video pays nothing.
  A bare <video> element in fullscreen can't host the overlay, so there the
  filter simply disappears at once.

## Notes

- Glow uses `backdrop-filter`, which is the heaviest layer. Set Glow to 0 if
  video playback gets choppy; that layer is then removed entirely.
- Visuals live in `src/crt-filter.css` (one rule per layer).
