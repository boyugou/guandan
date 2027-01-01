// Many clips in one file. art/voices.py and art/sounds.py make them.

/** Where a clip lies, in seconds after the blip with which every file begins. */
export type Cut = readonly [start: number, length: number];

export interface Sprite {
  buffer: AudioBuffer;
  /** When the blip is heard. */
  zero: number;
}

/** Browsers disagree by up to a tenth of a second about how much silence an AAC file begins with. So the blip tells. */
export function findBlip(d: Float32Array, rate: number): number {
  const end = Math.min(d.length, Math.round(0.3 * rate));
  let top = 0;
  for (let i = 0; i < end; i++) top = Math.max(top, Math.abs(d[i]));
  if (top < 0.1) return 0.1;
  for (let i = 0; i < end; i++) if (Math.abs(d[i]) > top / 2) return i / rate;
  return 0.1;
}

/** Decoded at the rate of the file: that of the speakers would only take more memory. */
export async function unwrap(url: string, channels: number, rate: number): Promise<Sprite> {
  const answer = await fetch(url);
  // An app that serves its own files may leave the status at 0.
  if (!answer.ok && answer.status) throw new Error(`${url}: ${answer.status}`);
  const buffer = await new OfflineAudioContext(channels, 1, rate).decodeAudioData(await answer.arrayBuffer());
  return { buffer, zero: findBlip(buffer.getChannelData(0), buffer.sampleRate) };
}
