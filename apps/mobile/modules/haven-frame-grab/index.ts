import { requireOptionalNativeModule } from "expo";

type Native = { grab(quality: number): Promise<string> };

/** Missing on Android, on the web, and in builds made before this module existed. */
const native = requireOptionalNativeModule<Native>("HavenFrameGrab");

/** Name of the pass-through video effect to put on the host's camera track, or null if unavailable. */
export const frameGrabEffect: string | null = native ? "haven-frame-grab" : null; // must match kProcessorName in HavenFrameKeeper.m

/** Saves the newest frame of the live camera as a JPEG and returns its file URL, or null if that isn't possible. */
export async function grabLiveFrame(quality = 0.85): Promise<string | null> {
  if (!native) return null;
  try {
    return await native.grab(quality);
  } catch {
    return null;
  }
}

type VoiceNative = {
  requestPermission(): Promise<boolean>;
  start(locale: string | null): Promise<void>;
  stop(): Promise<void>;
  addListener(event: "onSpeech", cb: (e: { text: string; session: number; isFinal: boolean }) => void): { remove(): void };
  addListener(event: "onError", cb: (e: { message: string }) => void): { remove(): void };
};

/** Missing on Android, on the web, and in builds made before hands-free selling existed. */
const voice = requireOptionalNativeModule<VoiceNative>("HavenLiveVoice");

/** True when this build can listen for "item sell" during a live show. */
export const liveVoiceAvailable = !!voice;

/**
 * Listens to the host's live microphone and reports the running transcript. Returns a stop function.
 * Throws when speech recognition permission is off.
 */
export async function listenLive(onSpeech: (text: string, session: number, isFinal: boolean) => void, onError: (message: string) => void): Promise<() => void> {
  if (!voice) throw new Error("Hands-free selling needs the latest app update.");
  if (!(await voice.requestPermission())) throw new Error("Speech recognition is off for Haven. Turn it on in Settings > Haven.");
  const subs = [voice.addListener("onSpeech", (e) => onSpeech(e.text, e.session, e.isFinal)), voice.addListener("onError", (e) => onError(e.message))];
  await voice.start(null);
  return () => {
    subs.forEach((s) => s.remove());
    voice.stop().catch(() => {});
  };
}
