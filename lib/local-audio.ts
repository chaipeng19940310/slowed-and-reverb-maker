export type PCM = Pick<AudioBuffer, 'length' | 'duration' | 'sampleRate' | 'numberOfChannels' | 'getChannelData'>;

function pcm(channels: Float32Array<ArrayBuffer>[], sampleRate: number): PCM {
  const length = channels[0].length;
  return { length, duration: length / sampleRate, sampleRate, numberOfChannels: channels.length,
    getChannelData: i => channels[i] };
}

export async function readTrack(file: File): Promise<PCM> {
  const bytes = await file.arrayBuffer();
  try {
    // Decoding transfers ownership. Keep the original intact for codec fallback.
    const offline = new OfflineAudioContext(1, 1, 44100);
    const decoded = await offline.decodeAudioData(bytes.slice(0));
    if (decoded.length) return decoded;
  } catch { /* Missing Web Audio or system codec. */ }
  if (!/\.mp3$/i.test(file.name) && !/audio\/(mpeg|mp3)/i.test(file.type)) throw Error('Unsupported audio');
  let MPEGDecoder;
  try {
    ({ MPEGDecoder } = await import('mpg123-decoder'));
  } catch {
    // The decoder package (script + WASM) itself failed to load — a different
    // failure from a file we cannot parse, so callers show a different reason.
    throw Error('decoder-load-failed');
  }
  const decoder = new MPEGDecoder();
  try {
    await decoder.ready;
    const {channelData, sampleRate, samplesDecoded} = decoder.decode(new Uint8Array(bytes.slice(0)));
    if (!samplesDecoded || !sampleRate) throw Error('Empty MP3');
    if (typeof AudioBuffer !== 'undefined') {
      const buffer = new AudioBuffer({length: samplesDecoded, sampleRate, numberOfChannels: channelData.length});
      channelData.forEach((data, i) => buffer.getChannelData(i).set(data));
      return buffer;
    }
    return pcm(channelData.map(data => data.slice()), sampleRate);
  } finally { decoder.free(); }
}

// Software path for browsers without OfflineAudioContext. Overlap adjacent
// grains at original pitch when locked; otherwise interpolate at playback speed.
export async function softwareMix(input: PCM, speed: number, wet: number, keepPitch: boolean, length: number, tail: number) {
  const sr = input.sampleRate, hop = Math.round(sr * .04);
  const channels: Float32Array<ArrayBuffer>[] = [];
  for (let c = 0; c < input.numberOfChannels; c++) {
    const src = input.getChannelData(c), out = new Float32Array(length);
    const sample = (p: number) => {
      const n = Math.floor(p), f = p - n;
      return (src[n] || 0) * (1-f) + (src[n+1] || 0) * f;
    };
    // Parallel feedback combs with staggered delays and a -60 dB tail.
    const delays = [31, 37, 41, 47, 53, 59].map(ms => {
      const size = Math.round((ms + c * 1.3) * sr / 1000);
      return {ring: new Float32Array(size), gain: Math.pow(.001, size / (sr * tail)), pos: 0};
    });
    for (let i = 0; i < length; i++) {
      if (i % 524288 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      let dry = sample(i * speed);
      if (keepPitch && i * speed < src.length) {
        const phase = i % hop, start = (i - phase) * speed + phase;
        const fade = i < hop ? 1 : phase / hop;
        dry = sample(start) * fade + sample(start + hop * (1-speed)) * (1-fade);
      }
      let room = 0;
      if (wet) for (const d of delays) {
        const echo = d.ring[d.pos];
        room += echo;
        d.ring[d.pos] = dry + echo * d.gain;
        if (++d.pos === d.ring.length) d.pos = 0;
      }
      out[i] = dry * (1 - .25 * wet) + room * wet * .16;
    }
    channels.push(out);
  }
  return pcm(channels, sr);
}
