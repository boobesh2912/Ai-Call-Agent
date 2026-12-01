import type { Env } from "./env";

/**
 * Generate speech in Boo's cloned voice with Fish Audio. Returns MP3 bytes.
 * https://docs.fish.audio/ — POST /v1/tts with the voice model as reference_id.
 */
export async function fishTts(env: Env, text: string, timeoutMs = 9000): Promise<ArrayBuffer> {
  const res = await fetch("https://api.fish.audio/v1/tts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.FISH_API_KEY}`,
      "Content-Type": "application/json",
      model: env.FISH_MODEL,
    },
    body: JSON.stringify({
      text,
      reference_id: env.FISH_VOICE_ID,
      format: "mp3",
      mp3_bitrate: 64,
      normalize: true,
      latency: "balanced",
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Fish Audio error ${res.status}: ${detail.slice(0, 200)}`);
  }
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength < 200) throw new Error("Fish Audio returned empty audio");
  return bytes;
}
