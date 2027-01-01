import { createStore } from "../store";

export interface MusicSettings {
  enabled: boolean; // let the music decide how long an image is shown
  source: "midi" | "tap"; // MIDI clock, or a tempo you tap / dial in
  inputId: string; // which MIDI input to listen to
  bpm: number; // tapped / manual tempo (also the fallback when no MIDI clock arrives)
  beatsPerImage: number;
  finishBeats: number; // beats per image while finishing
  lock: boolean; // MIDI only: change image exactly on the beat instead of after a calculated time
  transport: boolean; // MIDI only: Start/Continue = play, Stop = pause
}

export const DEFAULT_MUSIC: MusicSettings = {
  enabled: false,
  source: "midi",
  inputId: "",
  bpm: 120,
  beatsPerImage: 16,
  finishBeats: 8,
  lock: true,
  transport: false,
};

export const musicSettings = createStore<MusicSettings>("kbg:music", DEFAULT_MUSIC);
