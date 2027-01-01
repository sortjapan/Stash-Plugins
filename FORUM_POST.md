Drafts for the Stash forum (Plugins category). One thread per plugin, same style as other
plugin threads. Replace <USER>, <REPO> and the screenshots.

---

## Title: Ken Burns Galleries

| | |
| --- | --- |
| **Summary** | Fullscreen photo slideshows of your galleries with Ken Burns pan/zoom, colour backgrounds, a performer picker and optional Handy 2 control |
| **Repository** | https://github.com/<USER>/<REPO> |
| **Source URL** | https://<USER>.github.io/<REPO>/index.yml |
| **License** | MIT |
| **Requires** | A recent Stash with UI plugin support |

**Credits:** the Get ready page embeds Jost Black (SIL OFL 1.1).

**AI disclosure:** large parts of this plugin were written with AI assistance. Please review the
code before installing, especially the Handy control, which moves a physical device.

### What it does
- Adds a **Slideshows** item to the main menu.
- **Landing page:** a performer picker (10 in view, endless scroll, circular photos, sort
  by newest scene / recently played / most O / highest rated / youngest / most galleries / name,
  optional "hide men"), rows for recently played performers, highest rated and newest galleries.
- **Slideshow:** opens fullscreen straight from a gallery. Ken Burns zoom/pan/tilt with separate
  settings for landscape and portrait images, background in black / colours from the image /
  blurred copy, optional face zoom (experimental, needs the browser's FaceDetector).
- **Finishing mode:** the last 10-25 % of the gallery can use a different time per image and its
  own stroke curve.
- **Handy 2 (optional):** every slide change is beat 1 of a stroke curve. Curves are drawn in a
  built-in editor; use one curve, random or in sequence, changing every N images. Range and max
  speed limits, STOP button, and the device stops on pause / close.

- **Rating and o-counter per image:** keys 1-5 / 0 / O, or with the mouse: hold the button until the
  champagne bar is full (o), or hold and draw circles (hearts). Saved to Stash.
- **Quiet screen:** no controls popping up; mouse to the left/right edge = previous/next.
- **Choose next show** after the last image (same star + two similar/random, with reasons).

- **Get ready page** (Y2K style) before each gallery: profile picture, country, "Lisa from UK in Blast off",
  and the first / middle / last image.
- **Music:** image time from a MIDI clock (or tap tempo): beats per image, change exactly on the beat,
  MIDI Start/Stop = play/pause. Needs Web MIDI (Chrome/Edge/Firefox on https or localhost).

### Installation
Settings → Plugins → Available Plugins → Add Source → paste the Source URL above, then install
**Ken Burns Galleries**. Hard-refresh the browser.

### Handy setup
Enter your Handy *Application ID* and *Connection key* in the slideshow settings (Handy tab). They
are stored in your browser's local storage. The plugin talks to handyfeeling.com (allowed through
the plugin's `csp` setting).

### Support
Please post issues on GitHub, and include any red errors from the browser console (F12).

---

## Title: CRT Filter

| | |
| --- | --- |
| **Summary** | CRT look over the whole screen: glow, scanlines, RGB mask, vignette, flicker |
| **Repository** | https://github.com/<USER>/<REPO> |
| **Source URL** | https://<USER>.github.io/<REPO>/index.yml |
| **License** | MIT |

**AI disclosure:** written with AI assistance. Please review the code before installing.

### What it does
- A "CRT" button in the main menu opens a panel with sliders and presets (Subtle / Classic / Heavy).
- `Ctrl+Alt+C` switches the filter on/off. Settings are remembered.
- In fullscreen players and slideshows the filter dissolves (optional) and fades back in afterwards.
- The glow uses `backdrop-filter`; set Glow to 0 if video playback gets choppy.

### Installation
Same source URL as above; install **CRT Filter**.
