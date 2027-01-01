import { h, useState } from "./react";
import { Check, Range, Select, TextField } from "./controls";
import { CurveEditor } from "./CurveEditor";
import { fetchStashHandyKey } from "./api";
import { faceDetectionAvailable } from "./kenburns";
import { DEFAULT_SETTINGS, KbOrient, settingsStore } from "./settings";
import { handySettings } from "./handy/settings";
import { handy, useHandyStatus } from "./handy/controller";
import { PRESETS, Pattern, makePattern } from "./handy/curves";
import { midiClock, useMidi } from "./music/midi";
import { musicSettings } from "./music/settings";
import { tapTempo } from "./music/tempo";

export type Tab = "look" | "handy" | "patterns" | "music" | "keys";

/* ------------------------------- Look tab ------------------------------- */

function OrientBlock({ title, o, onChange }: { title: string; o: KbOrient; onChange: (p: Partial<KbOrient>) => void }) {
  return (
    <div className="kbg-set-block">
      <h4>{title}</h4>
      <Range label="Zoom from" value={o.zoomMin} min={1} max={1.6} step={0.01} unit="×" onChange={(v) => onChange({ zoomMin: v })} />
      <Range label="Zoom to" value={o.zoomMax} min={1} max={2} step={0.01} unit="×" onChange={(v) => onChange({ zoomMax: v })} />
      <Range label="Pan" value={o.pan} min={0} max={150} unit="%" onChange={(v) => onChange({ pan: v })} />
      <Range label="Tilt" value={o.tilt} min={0} max={8} step={0.5} unit="°" onChange={(v) => onChange({ tilt: v })} />
      <Select label="Fit" value={o.fit} onChange={(v) => onChange({ fit: v })}
        options={[{ value: "auto", label: "Auto" }, { value: "cover", label: "Fill screen" }, { value: "contain", label: "Whole image" }]} />
    </div>
  );
}

function LookTab() {
  const s = settingsStore.use();
  const set = (p: any) => settingsStore.patch(p);
  const setOrient = (k: "landscape" | "portrait", p: Partial<KbOrient>) =>
    settingsStore.update((st) => ({ ...st, [k]: { ...st[k], ...p } }));
  const setFinishing = (p: Partial<typeof s.finishing>) =>
    settingsStore.update((st) => ({ ...st, finishing: { ...st.finishing, ...p } }));
  const faces = faceDetectionAvailable();

  return (
    <div>
      <div className="kbg-set-block">
        <h4>Playback</h4>
        <Range label="Seconds per image" value={s.duration} min={3} max={30} unit="s" onChange={(v) => set({ duration: v })} />
        <Select label="Effect" value={s.effect} onChange={(v) => set({ effect: v })}
          options={[{ value: "kenburns", label: "Ken Burns" }, { value: "fade", label: "Fade only" }]} />
        <Range label="Zoom-out chance" value={s.zoomOutChance} min={0} max={100} unit="%" onChange={(v) => set({ zoomOutChance: v })} />
        <Range label="Tilt chance" value={s.tiltChance} min={0} max={100} unit="%" onChange={(v) => set({ tiltChance: v })} />
        <Check label="Shuffle" checked={s.shuffle} onChange={(v) => set({ shuffle: v })} />
      </div>

      <div className="kbg-set-cols">
        <OrientBlock title="Landscape images" o={s.landscape} onChange={(p) => setOrient("landscape", p)} />
        <OrientBlock title="Portrait images" o={s.portrait} onChange={(p) => setOrient("portrait", p)} />
      </div>

      <div className="kbg-set-block">
        <h4>Background behind the image</h4>
        <Select label="Fill with" value={s.background} onChange={(v) => set({ background: v })}
          options={[
            { value: "black", label: "Black" },
            { value: "color", label: "Colours from the image" },
            { value: "blur", label: "Blurred copy of the image" },
          ]} />
        {s.background === "color" && (
          <Range label="Brightness" value={s.bgBrightness} min={20} max={100} unit="%" onChange={(v) => set({ bgBrightness: v })} />
        )}
      </div>

      <div className="kbg-set-block">
        <h4>Controls</h4>
        <Select label="Show the controls" value={s.hud} onChange={(v) => set({ hud: v })}
          options={[
            { value: "edges", label: "When the mouse rests at the top/bottom edge" },
            { value: "move", label: "Whenever the mouse moves" },
            { value: "keys", label: "Only with the H key (or when paused)" },
          ]} />
        <Check label="Mouse to the left/right edge = previous/next" checked={s.edgeSwipe} onChange={(v) => set({ edgeSwipe: v })} />
        <Check label="Hold the mouse button = o, draw circles = hearts" checked={s.gestures} onChange={(v) => set({ gestures: v })} />
        <Range label="Hold for o" value={s.oHoldSeconds} min={2} max={10} unit=" s" onChange={(v) => set({ oHoldSeconds: v })} />
        <Check label="Choose the next show after the last image" checked={s.endScreen} onChange={(v) => set({ endScreen: v })} />
        <Check label="Show the Get ready page before a gallery starts" checked={s.getReady} onChange={(v) => set({ getReady: v })} />
        {s.getReady && (
          <Range label="Start after" value={s.getReadySeconds} min={0} max={20} unit=" s" onChange={(v) => set({ getReadySeconds: v })} />
        )}
        {s.getReady && s.getReadySeconds === 0 && <p className="kbg-note">0 = wait until you click or press Enter.</p>}
      </div>

      <div className="kbg-set-block">
        <h4>Finishing mode</h4>
        <Check label="Speed up (or slow down) at the end of the gallery" checked={s.finishing.enabled}
          onChange={(v) => setFinishing({ enabled: v })} />
        <Range label="Last part" value={s.finishing.percent} min={10} max={25} unit="%" onChange={(v) => setFinishing({ percent: v })} />
        <Range label="Seconds per image" value={s.finishing.duration} min={1} max={30} unit="s" onChange={(v) => setFinishing({ duration: v })} />
        <p className="kbg-note">The finishing curve and its strokes per image are chosen in the Handy tab.</p>
      </div>

      <div className="kbg-set-block">
        <h4>Faces</h4>
        <Check label="Zoom in on faces (experimental)" checked={s.faceZoom} onChange={(v) => set({ faceZoom: v })} />
        {!faces && s.faceZoom && (
          <p className="kbg-note">
            This browser has no face detection (Chrome/Edge only, behind the flag
            chrome://flags/#enable-experimental-web-platform-features). Images are zoomed as usual.
          </p>
        )}
      </div>

      <button className="kbg-link" onClick={() => settingsStore.update(() => ({ ...DEFAULT_SETTINGS }))}>
        Reset look to defaults
      </button>
    </div>
  );
}

/* ------------------------------- Handy tab ------------------------------- */

function HandyTab({ goPatterns }: { goPatterns: () => void }) {
  const s = handySettings.use();
  const st = useHandyStatus();
  const [keyMsg, setKeyMsg] = useState("");
  const [diag, setDiag] = useState("");
  const set = (p: any) => handySettings.patch(p);
  const active = s.patterns.find((p) => p.id === s.activeId) ?? s.patterns[0];

  const useStashKey = async () => {
    try {
      const k = await fetchStashHandyKey();
      if (k) { set({ connectionKey: k }); setKeyMsg("Key copied from Stash."); }
      else setKeyMsg("Stash has no Handy key saved.");
    } catch (e: any) { setKeyMsg(String(e?.message ?? e)); }
  };

  const dot: Record<string, string> = { off: "grey", connecting: "orange", ready: "green", playing: "green", error: "red" };

  return (
    <div>
      <p className="kbg-note">
        Controls a Handy 2 through Handy's cloud (API v3). The slide change is beat 1 of the
        curve, which then repeats. Start with a small range and a low max speed.
      </p>

      <div className="kbg-set-block">
        <h4>Connection</h4>
        <TextField label="Application ID" value={s.appId} onChange={(v) => set({ appId: v.trim() })} placeholder="from your Handy account (API key)" />
        <TextField label="Connection key" type="password" value={s.connectionKey} onChange={(v) => set({ connectionKey: v.trim() })} />
        <div className="kbg-set-row kbg-set-actions">
          <button className="btn btn-secondary btn-sm" onClick={useStashKey}>Use the key from Stash</button>
          <button className="btn btn-secondary btn-sm" onClick={() => handy.connect()}>Connect / test</button>
          <button className="btn btn-secondary btn-sm" onClick={async () => {
            setDiag("Running…");
            setDiag((await handy.diagnose()).join("\n"));
          }}>Diagnose</button>
          <span className={"kbg-dot kbg-dot-" + dot[st.status]} />
          <span className="kbg-status">{st.status}{st.message ? ` - ${st.message}` : ""}</span>
        </div>
        {keyMsg && <p className="kbg-note">{keyMsg}</p>}
        {diag && <pre className="kbg-diag">{diag}</pre>}
        <TextField label="API address" value={s.apiBase} onChange={(v) => set({ apiBase: v.trim() })} />
      </div>

      <div className="kbg-set-block">
        <h4>Motion</h4>
        <Check label="Handy on during slideshows" checked={s.enabled} onChange={(v) => set({ enabled: v })} />
        <Range label="Lowest point" value={s.rangeMin} min={0} max={95} unit="%" onChange={(v) => set({ rangeMin: Math.min(v, s.rangeMax - 5) })} />
        <Range label="Highest point" value={s.rangeMax} min={5} max={100} unit="%" onChange={(v) => set({ rangeMax: Math.max(v, s.rangeMin + 5) })} />
        <Range label="Max speed" value={s.maxSpeed} min={50} max={400} step={10} unit="%/s" onChange={(v) => set({ maxSpeed: v })} />
        <Range label="Strokes per image" value={s.cyclesPerSlide} min={1} max={32} onChange={(v) => set({ cyclesPerSlide: v })} />
        <Range label="Sync delay" value={Math.max(700, s.latencyMs)} min={700} max={2000} step={50} unit=" ms" onChange={(v) => set({ latencyMs: v })} />
      </div>

      <div className="kbg-set-block">
        <h4>Curves</h4>
        <Select label="Use" value={s.mode} onChange={(v) => set({ mode: v })}
          options={[
            { value: "fixed", label: "One curve" },
            { value: "random", label: "Random curve" },
            { value: "sequence", label: "Curves in order" },
          ]} />
        {s.mode === "fixed" ? (
          <Select label="Curve" value={active?.id ?? ""} onChange={(v) => set({ activeId: v })}
            options={s.patterns.map((p) => ({ value: p.id, label: p.name }))} />
        ) : (
          <Range label="Change every" value={s.every} min={1} max={50} unit=" images" onChange={(v) => set({ every: v })} />
        )}
        <Select label="Finishing curve" value={s.finishPatternId} onChange={(v) => set({ finishPatternId: v })}
          options={[{ value: "", label: "Same as above" }, ...s.patterns.map((p) => ({ value: p.id, label: p.name }))]} />
        {s.finishPatternId !== "" && (
          <Range label="Finishing strokes/image" value={s.finishCycles} min={0} max={32} onChange={(v) => set({ finishCycles: v })} />
        )}
        {s.finishPatternId !== "" && s.finishCycles === 0 && <p className="kbg-note">0 = same number of strokes per image as normal.</p>}
        <div className="kbg-set-row kbg-set-actions">
          <button className="btn btn-secondary btn-sm" onClick={goPatterns}>Edit curves…</button>
          <button className="btn btn-secondary btn-sm" disabled={!active} onClick={() => active && handy.test(active)}>Test 8 s</button>
          <button className="btn btn-danger btn-sm" onClick={() => handy.panic()}>STOP</button>
          {st.pattern && st.status === "playing" && <span className="kbg-status">playing: {st.pattern}</span>}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Patterns tab ------------------------------ */

function PatternsTab() {
  const s = handySettings.use();
  const look = settingsStore.use();
  const [sel, setSel] = useState(s.activeId);
  const pattern = s.patterns.find((p) => p.id === sel) ?? s.patterns[0];

  const setPatterns = (patterns: Pattern[], extra: any = {}) => handySettings.patch({ patterns, ...extra });
  const replace = (p: Pattern) => setPatterns(s.patterns.map((q) => (q.id === p.id ? p : q)));

  const add = (base?: Pattern) => {
    const np = base ? { ...makePattern(), name: base.name + " copy", smooth: base.smooth, points: base.points.map((q) => ({ ...q })) } : makePattern();
    setPatterns([...s.patterns, np]);
    setSel(np.id);
  };

  const remove = () => {
    if (s.patterns.length < 2 || !pattern) return;
    const rest = s.patterns.filter((p) => p.id !== pattern.id);
    setPatterns(rest, s.activeId === pattern.id ? { activeId: rest[0].id } : {});
    setSel(rest[0].id);
  };

  if (!pattern) return null;
  // The preview runs at the real stroke speed
  const previewMs = Math.max(600, (look.duration * 1000) / Math.max(1, s.cyclesPerSlide));

  return (
    <div>
      <div className="kbg-set-row kbg-set-actions">
        <select value={pattern.id} onChange={(e: any) => setSel(e.target.value)}>
          {s.patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn btn-secondary btn-sm" onClick={() => add()}>New</button>
        <button className="btn btn-secondary btn-sm" onClick={() => add(pattern)}>Duplicate</button>
        <button className="btn btn-secondary btn-sm" disabled={s.patterns.length < 2} onClick={remove}>Delete</button>
      </div>

      <TextField label="Name" value={pattern.name} onChange={(v) => replace({ ...pattern, name: v })} />
      <CurveEditor pattern={pattern} cycleMs={previewMs} onChange={replace} />
      <p className="kbg-note">
        Drag the points. Double-click empty space to add one, double-click a point (or Alt+click) to remove it.
        Left edge = start of a stroke (the slide change). Up = top of the stroke range.
      </p>

      <div className="kbg-set-row kbg-set-actions">
        <Check label="Smooth" checked={pattern.smooth} onChange={(v) => replace({ ...pattern, smooth: v })} />
        <select value="" onChange={(e: any) => {
          const pr = PRESETS.find((x) => x.name === e.target.value);
          if (pr) replace({ ...pattern, smooth: pr.smooth, points: pr.points.map((q) => ({ ...q })) });
        }}>
          <option value="">Replace with preset…</option>
          {PRESETS.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
        </select>
        <button className="btn btn-secondary btn-sm" onClick={() => handy.test(pattern)}>Test 8 s</button>
        <button className="btn btn-danger btn-sm" onClick={() => handy.panic()}>STOP</button>
      </div>
    </div>
  );
}

/* -------------------------------- Music tab -------------------------------- */

function MusicTab() {
  const m = musicSettings.use();
  const midi = useMidi();
  const set = (p: any) => musicSettings.patch(p);
  const live = m.source === "midi" && midi.receiving && midi.bpm > 0;
  const bpm = live ? midi.bpm : m.bpm;
  const secs = (beats: number) => Math.min(120, Math.max(1, (beats * 60) / bpm));

  let status = "";
  if (m.source === "midi" && midi.supported) {
    if (midi.status === "off") status = "Press “Connect MIDI” to let the browser see your MIDI devices.";
    else if (midi.status === "requesting") status = "Waiting for permission…";
    else if (midi.status === "denied" || midi.status === "error") status = midi.message;
    else if (!midi.inputs.length) status = "No MIDI inputs found. Start your music program or connect the device.";
    else if (midi.receiving) status = `Receiving MIDI clock: ${midi.bpm ? midi.bpm.toFixed(1) : "…"} BPM${midi.running ? " (playing)" : ""}`;
    else status = "Connected, but no clock yet. Switch on “send MIDI clock” in the sender.";
  }

  return (
    <div>
      <p className="kbg-note">
        Let the music decide how long each image is shown. The tempo comes from a MIDI clock (a DJ program,
        a DAW or a drum machine) or from tapping along (key T).
      </p>

      <div className="kbg-set-block">
        <h4>Tempo</h4>
        <Check label="Follow the music" checked={m.enabled} onChange={(v) => { set({ enabled: v }); if (v && m.source === "midi") midiClock.enable(); }} />
        <Select label="Tempo from" value={m.source} onChange={(v) => { set({ source: v }); if (v === "midi") midiClock.enable(); }}
          options={[{ value: "midi", label: "MIDI clock" }, { value: "tap", label: "Tap / manual tempo" }]} />

        {m.source === "midi" && !midi.supported && <p className="kbg-note">{midi.message}</p>}
        {m.source === "midi" && midi.supported && (
          <div>
            <div className="kbg-set-row kbg-set-actions">
              <button className="btn btn-secondary btn-sm" onClick={() => midiClock.enable()}>Connect MIDI</button>
              <span className={"kbg-dot kbg-dot-" + (midi.receiving ? "green" : midi.status === "ready" ? "orange" : "grey")} />
              <span className="kbg-status">{status}</span>
            </div>
            {midi.inputs.length > 0 && (
              <Select label="MIDI input" value={m.inputId && midi.inputs.some((i) => i.id === m.inputId) ? m.inputId : midi.inputs[0].id}
                onChange={(v) => midiClock.select(v)} options={midi.inputs.map((i) => ({ value: i.id, label: i.name }))} />
            )}
          </div>
        )}

        <Range label={m.source === "midi" ? "Fallback tempo" : "Tempo"} value={Math.round(m.bpm)} min={40} max={220} unit=" BPM" onChange={(v) => set({ bpm: v })} />
        <div className="kbg-set-row kbg-set-actions">
          <button className="btn btn-secondary btn-sm" onClick={() => tapTempo()}>Tap tempo (T)</button>
          <span className="kbg-status">{live ? "The MIDI clock is in charge while it is running." : `Using ${Math.round(m.bpm)} BPM`}</span>
        </div>
      </div>

      <div className="kbg-set-block">
        <h4>Images</h4>
        <Range label="Beats per image" value={m.beatsPerImage} min={1} max={64} onChange={(v) => set({ beatsPerImage: v })} />
        <Range label="Beats per image (finishing)" value={m.finishBeats} min={1} max={64} onChange={(v) => set({ finishBeats: v })} />
        <p className="kbg-note">
          At {bpm.toFixed(0)} BPM: {m.beatsPerImage} beats = {secs(m.beatsPerImage).toFixed(1)} s per image
          ({m.finishBeats} beats = {secs(m.finishBeats).toFixed(1)} s while finishing).
          The Handy strokes per image follow along, so a stroke every beat is “strokes per image = beats per image”.
        </p>
        {m.source === "midi" && (
          <div>
            <Check label="Change image exactly on the beat" checked={m.lock} onChange={(v) => set({ lock: v })} />
            <Check label="MIDI Start / Stop = play / pause" checked={m.transport} onChange={(v) => set({ transport: v })} />
          </div>
        )}
      </div>

      <p className="kbg-note">
        MIDI in the browser needs Chrome, Edge or Firefox on an https:// or localhost address, and not Safari/iPhone.
        Route the clock from your program to a virtual MIDI port (IAC Driver on Mac, loopMIDI on Windows) and pick it here.
      </p>
    </div>
  );
}

/* -------------------------------- Keys tab -------------------------------- */

const KEYS: [string, string][] = [
  ["Space", "Pause / play"],
  ["← / →", "Previous / next image"],
  ["O", "Register an o on this image"],
  ["1 – 5", "Rate this image with 1–5 hearts"],
  ["0", "Remove the rating"],
  ["H", "Show / hide the controls"],
  ["S", "Settings"],
  ["D", "Handy on / off"],
  ["T", "Tap the tempo (switches on tap tempo)"],
  ["+ / −", "Longer / shorter time per image"],
  ["?", "This list"],
  ["Esc", "Close the dialog, then the slideshow"],
  ["1 / 2 / 3, R", "On the end screen: pick a show / replay"],
];

function KeysTab() {
  return (
    <div>
      <div className="kbg-set-block">
        <h4>Keyboard</h4>
        <table className="kbg-keys">
          <tbody>
            {KEYS.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div className="kbg-set-block">
        <h4>Mouse and touch</h4>
        <table className="kbg-keys">
          <tbody>
            <tr><td><kbd>Hold</kbd></td><td>Hold the mouse button still until the champagne bar is full: an o is registered</td></tr>
            <tr><td><kbd>Circles</kbd></td><td>Hold the button and draw circles: the longer you go, the more hearts; let go to set the rating</td></tr>
            <tr><td><kbd>Edges</kbd></td><td>Move the mouse to the left / right edge for previous / next</td></tr>
            <tr><td><kbd>Swipe</kbd></td><td>On touch: swipe left / right. Tap to show the controls</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* --------------------------------- Dialog --------------------------------- */

export function SettingsDialog({ onClose, initialTab = "look" }: { onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const tabs: [Tab, string][] = [["look", "Look"], ["handy", "Handy"], ["patterns", "Curves"], ["music", "Music"], ["keys", "Keys"]];

  return (
    <div className="kbg-dialog-back" onMouseDown={onClose}>
      <div className="kbg-dialog" onMouseDown={(e: any) => e.stopPropagation()}>
        <div className="kbg-dialog-head">
          <div className="kbg-tabs">
            {tabs.map(([id, label]) => (
              <button key={id} className={"kbg-tab" + (tab === id ? " kbg-tab-on" : "")} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          <button className="kbg-btn" title="Close" onClick={onClose}>✕</button>
        </div>
        <div className="kbg-dialog-body">
          {tab === "look" && <LookTab />}
          {tab === "handy" && <HandyTab goPatterns={() => setTab("patterns")} />}
          {tab === "patterns" && <PatternsTab />}
          {tab === "music" && <MusicTab />}
          {tab === "keys" && <KeysTab />}
        </div>
      </div>
    </div>
  );
}
