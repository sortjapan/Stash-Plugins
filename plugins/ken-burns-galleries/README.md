# Ken Burns Galleries v2 (Stash plugin)

Adds a **Slideshows** item to Stash's main menu: performer picker, recently
played performers, best rated and newest galleries. Click a gallery and it
starts as a fullscreen slideshow.

## New in 0.3

- **Rate and "o" per image** (saved to Stash): keys `1`-`5` rate with hearts, `0` clears, `O` adds an o.
  With the mouse: hold the button still until the champagne bar is full = o; hold and draw circles =
  hearts (the longer you keep going the more hearts; let go to save). The slideshow never changes
  image during these. The o comes with a radial glow / zoom-blur animation.
- **Quiet screen**: the controls no longer pop up when the mouse moves. Rest the mouse at the top/bottom
  edge, press `H`, or pause. Mouse to the left/right edge = previous/next. (All configurable.)
- **Choose next show** after the last image: three suggestions (same star + two similar/random) shown
  with the gallery's middle image, the first three performers in circles, and a reason.
- **Tilt chance** (like the zoom-out chance), and a settings dialog that fits under the iPhone address bar.
- Press `?` in the slideshow (or the Keys tab) for all shortcuts.

## Build / install

    npm install
    npm run build        # -> dist/

Copy the files in `dist/` (.yml, .js, .css) over the old ones in your Stash
plugins folder (same plugin id, so it replaces v1), then
Settings -> Plugins -> Reload plugins and hard-refresh the browser.

## What's new in v2

- **Ken Burns settings** (gear button in the slideshow, or the button on the page):
  zoom from/to, pan, tilt (rotation) and fit - separately for landscape and portrait images,
  plus zoom-out chance.
- **Background**: black, gradient from the image's own edge colours, or a blurred copy.
- **Faces** (experimental): zooms towards the biggest face. Needs the browser's
  `FaceDetector` (Chrome/Edge behind chrome://flags/#enable-experimental-web-platform-features).
  Without it, images are zoomed as usual.
- **Handy 2**: every slide change is beat 1 of a stroke curve, repeated N times per image.
  Curves are drawn in the built-in editor. Modes: one curve, random, or in sequence,
  changing every N images.
- **Performer picker** on the page: 10 in view, endless scroll, circular photos + first name,
  sort (newest scene, recently played, most O, highest rated, youngest, most galleries, name)
  and "Hide men". Only performers that appear in a gallery are listed.

## Handy setup

1. In the Handy tab enter your **Application ID** (API key from your Handy account) and
   **Connection key** (or press "Use the key from Stash").
2. "Connect / test", then "Test 8 s".
3. Tick "Handy on during slideshows", or press the Handy button in the slideshow bar.

Safety: the stroke is limited to your lowest/highest point and to a max speed
(a curve that would be too fast is stretched in time instead). Only about one slide
of motion is ever sent ahead, the device stops when you pause, open the settings,
close the slideshow or press STOP, and Esc always works.

The plugin manifest allows connections to handyfeeling.com (`ui.csp.connect-src`).
If you point "API address" somewhere else (e.g. a local bridge), add that address
to `csp` in `ken-burns-galleries.yml` too.

## Controls

Space = pause/play, left/right = previous/next, Esc = close dialog / slideshow,
swipe on touch.
