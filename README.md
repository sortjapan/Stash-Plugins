# Stash plugins

UI plugins for [Stash](https://stashapp.cc/), installable from Stash's plugin manager.

| Plugin | What it does |
| --- | --- |
| [Ken Burns Galleries](plugins/ken-burns-galleries) | Fullscreen photo slideshows of galleries with Ken Burns pan/zoom, colour backgrounds, a performer picker, a "finishing" mode and optional Handy 2 control with editable stroke curves. |
| [CRT Filter](plugins/crt-filter) | Gives the whole screen a CRT look: glow, scanlines, RGB mask, vignette, flicker. Dissolves in fullscreen. |

> **Note:** much of this code was written with AI assistance. Read it before you install it,
> especially the Handy control, which drives a physical device.

## Install

In Stash: **Settings → Plugins → Available Plugins → Add Source**, and use

    Name:        Sortjapan plugins
    Source URL:  https://raw.githubusercontent.com/sortjapan/Stash-Plugins/main/index.yml

Then tick the plugins you want and press *Install*. Hard-refresh the browser afterwards.

Manual install: copy the folder `ken-burns-galleries/` and/or `crt-filter/` from this repo
into your Stash plugins folder and press *Settings → Plugins → Reload plugins*.

## Releasing a new version (for the maintainer)

1. Bump `version:` in the plugin's `src/<id>.yml`.
2. Run `npm run release:root` (needs Node 18+). It builds every plugin, writes `site/`,
   and copies `index.yml`, the zip files and the ready-to-copy plugin folders to the repo root.
3. Commit and push. Stash reads `index.yml` straight from the `main` branch.

`index.yml` contains the SHA-256 of every zip, so always commit the zips and the index together.

(Optional: the same output can be published with GitHub Pages and an Actions workflow instead
of committing the files; add one that runs `node scripts/release.mjs` and deploys `site/`.)

## Development

    cd plugins/<name>
    npm install
    npm run build            # -> dist/

For quick testing, copy `dist/` into your Stash plugins folder (`<id>/`), then
Settings → Plugins → Reload plugins.

## License

MIT, see [LICENSE](LICENSE).
