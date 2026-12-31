"use client";

/**
 * The slowed + reverb instrument: decode locally, render one buffer that holds
 * the slowed audio plus its full convolution tail, audition and encode that
 * same buffer for the download.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readTrack, softwareMix, type PCM } from "@/lib/local-audio";
import type { MixStrings } from "@/lib/ui-strings";
import { track } from "@/lib/analytics";
import { OfferCard } from "@/components/Paywall";

type Phase = "idle" | "decoding" | "rendering" | "encoding" | "ready" | "error";

export interface Rendered {
  buffer: PCM;
  dryEnd: number;
  tailEnd: number;
  speed: number;
  wet: number;
  name: string;
  url: string;
  bytes: number;
}

// No universal size cap (PRD: 不预定通用上限): a bigger file is attempted and an
// honest decode error with retry covers the device that cannot hold it.
const MIN_SPEED = 0.5;
const MAX_SPEED = 1.5;
const TAIL_SECONDS = 2.6;

// The result-moment offer, verbatim from the pricing contract's entry offer
// (components/Paywall.tsx paints it; the plan comparison lives on /pricing/).
// The card sits directly under a finished mix, where the visitor has just heard
// the value (owner request orq_r1axaxy62p), so it is reported and tracked with
// moment "result" / where "result" and carries the entry price only.
const RESULT_OFFER = {
  id: "pro",
  tierId: "pro",
  button: "Get Pro — $4.99/month",
  // The refund and cancel promise in the owner's contract (same wording as /pricing/ and /terms/):
  // 7 days to ask for a full refund, and a cancellation runs to the end of the paid period.
  terms:
    "7-day money-back guarantee. Billed monthly, cancel any time — cancellation runs to the end of the current billing period.",
  href: "/api/pay/checkout?plan=pro",
} as const;
const RESULT_TITLE = "Your mix is ready — keep this sound";
const BATCH_TITLE = "Your batch is ready — keep this sound";
const RESULT_BULLETS = [
  "The free plan exports one mix at a time: Pro runs batches of up to 10 WAVs, 100 per month.",
  "Save up to 30 custom presets on this device.",
];

function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(2)}`;
}

function stemOf(name: string): string {
  return name.replace(/\.[a-z0-9]+$/i, "");
}

// A clip this short ends before a visitor can reach the pause button, so the
// source length determines repeat for both auditions. Loop the entire active
// buffer, including the rendered tail; never repeat samples in the export.
const SHORT_CLIP_REPEAT_SECONDS = 10;

export function encodeWav(buffer: PCM): Blob {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let peak = 0;
  for (const channel of data) {
    for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(channel[i]));
  }
  const gain = 0.96 / Math.max(1, peak);
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const sample = data[c][i] * gain;
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** Exponentially decaying noise impulse — a real convolution reverb, built locally. */
function impulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulseBuffer = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const data = impulseBuffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulseBuffer;
}

/**
 * Render the slowed audio plus its full convolution tail into one buffer.
 *
 * `pitchFollows` (the default) slows the source itself, so the pitch drops with
 * the speed, exactly as the export always has. With it off the speed change
 * keeps the original pitch: the source is resampled at the new rate and
 * resampled back to shape, which preserves duration and restores pitch — a
 * time-stretch, done locally on the same buffer the download encodes.
 */
export async function renderMix(
  input: PCM,
  speed: number,
  wetPct: number,
  pitchFollows = true,
): Promise<PCM> {
  const wet = wetPct / 100;
  const sr = input.sampleRate;
  const keepPitch = !pitchFollows && Math.abs(speed - 1) >= 0.001;
  const dryLength = Math.ceil(input.length / speed);
  const length = dryLength + Math.ceil(sr * TAIL_SECONDS);
  if (typeof OfflineAudioContext === "undefined" || typeof AudioBuffer === "undefined" || !(input instanceof AudioBuffer)) {
    return softwareMix(input, speed, wet, keepPitch, length, TAIL_SECONDS);
  }
  const offline = new OfflineAudioContext(
    Math.min(2, input.numberOfChannels),
    length,
    sr,
  );
  const source = offline.createBufferSource();
  source.buffer = input;
  source.playbackRate.value = speed;
  // With the pitch held, undo the pitch drop the slower playback causes; the
  // duration stays the slowed length in both cases.
  if (keepPitch) source.detune.value = 1200 * Math.log2(1 / speed);

  const dryGain = offline.createGain();
  dryGain.gain.value = 1 - 0.25 * wet;
  source.connect(dryGain).connect(offline.destination);

  const convolver = offline.createConvolver();
  convolver.normalize = true;
  convolver.buffer = impulse(offline, TAIL_SECONDS, 2.4);
  const wetGain = offline.createGain();
  wetGain.gain.value = wet;
  const preDelay = offline.createDelay(0.2);
  preDelay.delayTime.value = 0.03;
  source.connect(preDelay).connect(convolver).connect(wetGain).connect(offline.destination);

  source.start(0);
  return offline.startRendering();
}

function peaksOf(buffer: PCM, buckets: number): number[] {
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / buckets));
  const peaks: number[] = [];
  let max = 0.0001;
  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    const start = b * step;
    for (let i = start; i < start + step && i < data.length; i += 8) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > max) max = peak;
  }
  return peaks.map((p) => p / max);
}

function Waveform({
  rendered,
  position,
  onSeek,
  ariaLabel,
  dryEndLabel,
  tailEndLabel,
}: {
  rendered: Rendered;
  position: number;
  onSeek: (seconds: number) => void;
  ariaLabel: string;
  dryEndLabel: string;
  tailEndLabel: string;
}) {
  const bars = useMemo(() => peaksOf(rendered.buffer, 220), [rendered]);
  const width = 880;
  const height = 120;
  const dryX = (rendered.dryEnd / rendered.tailEnd) * width;
  const mid = height / 2;
  return (
    <div className="wave-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="waveform"
        role="img"
        aria-label={ariaLabel}
        onClick={(event) => {
          const rect = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
          const frac = (event.clientX - rect.left) / rect.width;
          onSeek(Math.max(0, Math.min(1, frac)) * rendered.tailEnd);
        }}
      >
        {bars.map((p, i) => {
          const h = Math.max(2, p * (height - 12));
          return (
            <rect
              key={i}
              x={(i * width) / bars.length}
              y={mid - h / 2}
              width={width / bars.length - 1.4}
              height={h}
              rx={1.5}
              fill={i / bars.length <= (position / rendered.tailEnd || 0) ? "var(--accent)" : "#d9c9ce"}
            />
          );
        })}
        <line x1={dryX} x2={dryX} y1={0} y2={height} stroke="#a81f3a" strokeWidth={2} strokeDasharray="4 4" />
        <line x1={width - 1} x2={width - 1} y1={0} y2={height} stroke="rgba(31,20,24,.45)" strokeWidth={2} />
      </svg>
      <div className="wave-marks">
        <span>{dryEndLabel} {formatTime(rendered.dryEnd)}</span>
        <span>{tailEndLabel} {formatTime(rendered.tailEnd)}</span>
      </div>
    </div>
  );
}

interface FileMeta {
  name: string;
  seconds: number;
  size: number;
}


export function SingleMixTool({ t, onFileLoaded }: { t: MixStrings; onFileLoaded?: () => void }) {
  const [file, setFile] = useState<FileMeta | null>(null);
  const [buffer, setBuffer] = useState<PCM | null>(null);
  const [speed, setSpeed] = useState(0.85);
  const [wet, setWet] = useState(55);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pending, setPending] = useState<{ chosen: File; via: "pick" | "drop" | "example" } | null>(null);
  const [downloadRequest, setDownloadRequest] = useState({ url: "", count: 0 });
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  type Track = "mix" | "original";
  type Session = { who: Track; time: () => number; dispose: () => void; timer?: number };
  const current = useRef<Session | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [selected, setSelected] = useState<Track>("mix");
  const audition = session?.who ?? selected;
  // Pitch follows the speed by default (the classic slowed sound); off keeps
  // the source pitch and only stretches the length.
  const [pitchFollows, setPitchFollows] = useState(true);
  const [position, setPosition] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const [playError, setPlayError] = useState("");
  const ctxRef = useRef<AudioContext | null>(null);
  const offsetRef = useRef(0);
  const renderAbort = useRef(0);
  const renderInFlight = useRef(false);
  const pendingRerender = useRef(false);
  const renderDebounce = useRef<number | null>(null);
  const settingsRef = useRef({ speed: 0, wet: 0, pitchFollows: true });
  settingsRef.current = { speed, wet, pitchFollows };
  const runRenderRef = useRef<() => Promise<void>>(async () => {});
  // One measurement flag per moment (owner-accounts.md "Events"): the task's
  // first adjusted audition, whether this edit was actually auditioned before
  // the export, and whether that export already counted as previewed_export.
  const previewFlag = useRef(false);
  const auditionFlag = useRef(false);
  const previewExportFlag = useRef(false);

  const busy = phase === "decoding" || phase === "rendering" || phase === "encoding";

  const repeats = !!buffer && buffer.duration > 0 && buffer.duration < SHORT_CLIP_REPEAT_SECONDS;

  const stopPlayback = useCallback(() => {
    const old = current.current;
    current.current = null;
    setSession(null);
    if (!old) return;
    window.clearInterval(old.timer);
    old.dispose();
  }, []);

  useEffect(() => () => {
    ++renderAbort.current;
    if (renderDebounce.current !== null) {
      window.clearTimeout(renderDebounce.current);
      renderDebounce.current = null;
    }
    pendingRerender.current = false;
    renderInFlight.current = false;
    stopPlayback();
    void ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  }, [stopPlayback]);

  const play = useCallback((who: Track) => {
    const active = who === "mix" ? rendered?.buffer : buffer;
    if (!active) return;
    stopPlayback();
    resumeMix.current = false;
    setPlayError("");
    const start = who === selected && offsetRef.current < active.duration ? offsetRef.current : 0;
    offsetRef.current = start;
    setPosition(start);
    setSelected(who);
    const next: Session = { who, time: () => start, dispose: () => {} };
    current.current = next;
    const ended = () => {
      if (current.current !== next) return;
      stopPlayback();
      offsetRef.current = 0;
      setPosition(0);
    };
    const failed = () => {
      if (current.current !== next) return;
      ended();
      setPlayError("Playback was blocked — this site needs permission to play audio. Allow it, then try again.");
    };
    const started = () => {
      if (current.current !== next) return;
      setSession(next);
      next.timer = window.setInterval(() => {
        if (current.current === next) setPosition(next.time());
      }, 80);
      if (who === "mix") {
        if (!previewFlag.current) {
          previewFlag.current = true;
          track("adjusted_preview");
        }
        auditionFlag.current = true;
      }
    };
    let native = false;
    const fallback = () => {
      if (native || current.current !== next) return;
      native = true;
      next.dispose();
      next.dispose = () => {};
      next.time = () => start;
      try {
        const media = new Audio();
        // The decoded PCM is guaranteed playable here — the encoded original
        // may have needed the software decoder, so fall back to a WAV of it.
        const url = URL.createObjectURL(encodeWav(active));
        next.dispose = () => {
          media.onpause = media.onended = media.onerror = null;
          media.pause();
          media.removeAttribute("src");
          media.load();
          URL.revokeObjectURL(url);
        };
        media.onended = ended;
        media.onpause = () => {
          if (current.current !== next || !media.paused) return;
          if (media.ended) return ended();
          offsetRef.current = media.currentTime;
          setPosition(media.currentTime);
          stopPlayback();
        };
        media.onerror = failed;
        if (repeats) media.loop = true;
        media.src = url;
        if (start) media.currentTime = start;
        next.time = () => media.currentTime;
        void media.play().then(started, failed);
      } catch { failed(); }
    };
    try {
      if (typeof AudioBuffer === "undefined" || !(active instanceof AudioBuffer)) return fallback();
      const ctx = ctxRef.current ??= new AudioContext();
      const src = ctx.createBufferSource();
      next.dispose = () => {
        src.onended = null;
        try { src.stop(); } catch { /* never started */ }
        src.disconnect();
      };
      src.buffer = active;
      if (repeats) src.loop = true;
      src.connect(ctx.destination);
      src.onended = () => { if (!native) ended(); };
      const at = ctx.currentTime;
      src.start(0, start);
      next.time = repeats
        ? () => (start + ctx.currentTime - at) % active.duration
        : () => start + ctx.currentTime - at;
      void ctx.resume().then(started, fallback);
    } catch { fallback(); }
  }, [buffer, rendered, repeats, selected, stopPlayback]);

  const pause = useCallback(() => {
    const active = current.current;
    if (!active) return;
    offsetRef.current = active.time();
    setPosition(offsetRef.current);
    stopPlayback();
  }, [stopPlayback]);

  const seek = useCallback((seconds: number) => {
    offsetRef.current = seconds;
    setPosition(seconds);
    if (current.current) play(current.current.who);
  }, [play]);

  // Whether the current file came from the example track, so the sample block
  // can show its own verifiable result separate from the visitor's actions.
  const [viaExample, setViaExample] = useState(false);
  const loadFile = useCallback(
    async (chosen: File, via: "pick" | "drop" | "example" = "pick") => {
      setError("");
      const generation = ++renderAbort.current;
      if (renderDebounce.current !== null) {
        window.clearTimeout(renderDebounce.current);
        renderDebounce.current = null;
      }
      pendingRerender.current = false;
      stopPlayback();
      resumeMix.current = false;
      setPending({ chosen, via });
      setPlayError("");
      setPhase("decoding");
      try {
        const decoded = await readTrack(chosen);
        if (generation !== renderAbort.current) return;
        setBuffer(decoded);
        setFile({ name: chosen.name, seconds: decoded.duration, size: chosen.size });
        setPhase("idle");
        setPending(null);
        setSelected("mix");
        setViaExample(via === "example");
        autoRenderDone.current = false;
        offsetRef.current = 0;
        setPosition(0);
        previewFlag.current = false;
        auditionFlag.current = false;
        previewExportFlag.current = false;
        track("decode_success");
      } catch (err) {
        if (generation !== renderAbort.current) return;
        setPhase("error");
        setError(
          err instanceof Error && err.message === "decoder-load-failed"
            ? "The audio decoder could not be loaded — check your connection and try again."
            : t.errorUnreadable,
        );
      }
    },
    [stopPlayback, t.errorUnreadable],
  );

  const clearRenderDebounce = useCallback(() => {
    if (renderDebounce.current !== null) {
      window.clearTimeout(renderDebounce.current);
      renderDebounce.current = null;
    }
  }, []);

  const queueSettingsRender = useCallback(() => {
    pendingRerender.current = true;
    if (renderDebounce.current !== null) window.clearTimeout(renderDebounce.current);
    renderDebounce.current = window.setTimeout(() => {
      renderDebounce.current = null;
      if (!pendingRerender.current || renderInFlight.current) return;
      pendingRerender.current = false;
      void runRenderRef.current();
    }, 250);
  }, []);

  const runRender = useCallback(async () => {
    if (!buffer || !file) return;
    if (renderInFlight.current) {
      // Serialize jobs: never run two renderMix passes at once.
      pendingRerender.current = true;
      return;
    }
    clearRenderDebounce();
    if (current.current?.who === "mix") stopPlayback();
    if (selected === "mix" && !resumeMix.current) {
      offsetRef.current = 0;
      setPosition(0);
    }
    const token = ++renderAbort.current;
    const latest = settingsRef.current;
    const stageBox = { encoding: false };
    let completed = false;
    let timedOut = false;
    let timeoutId: number | undefined;
    let out: PCM | null = null;
    renderInFlight.current = true;
    pendingRerender.current = false;
    setPhase("rendering");
    setError("");
    try {
      const job = (async () => {
        const mixed = await renderMix(buffer, latest.speed, latest.wet, latest.pitchFollows);
        if (token !== renderAbort.current) return null;
        out = mixed;
        stageBox.encoding = true;
        setPhase("encoding");
        await new Promise((resolve) => window.setTimeout(resolve, 60));
        if (token !== renderAbort.current) return null;
        const wav = await encodeWav(mixed);
        return { mixed, blob: wav };
      })();
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => reject(new Error("RENDER_TIMEOUT")), 75000);
      });
      const result = await Promise.race([job, timeoutPromise]);
      if (token !== renderAbort.current || timedOut || !result) return;
      const url = URL.createObjectURL(result.blob);
      setPhase("ready");
      setRendered({
        buffer: result.mixed,
        dryEnd: buffer.duration / latest.speed,
        tailEnd: result.mixed.duration,
        speed: latest.speed,
        wet: latest.wet,
        name: `${stemOf(file.name)}-slowed-reverb.wav`,
        url,
        bytes: result.blob.size,
      });
      auditionFlag.current = false;
      previewExportFlag.current = false;
      completed = true;
    } catch (err) {
      const isTimeout = err instanceof Error && err.message === "RENDER_TIMEOUT";
      if (token !== renderAbort.current) return;
      if (isTimeout) {
        timedOut = true;
        ++renderAbort.current;
      }
      out = null;
      setPhase("error");
      if (isTimeout) {
        setError("Rendering took too long on this device and was stopped. Your audio file and settings are kept — tap Retry render, or close other apps and try again.");
      } else if (stageBox.encoding) {
        setError("Could not prepare the WAV. Your file and settings are kept — try again.");
      } else {
        setError("Rendering failed on this device. Your file and settings are kept — try the mix again.");
      }
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      out = null;
      renderInFlight.current = false;
      // Only auto-run a queued follow-up after a successful render; after an error
      // wait for an explicit retry or another settings change.
      if (completed && !timedOut && token === renderAbort.current && pendingRerender.current) {
        pendingRerender.current = false;
        renderDebounce.current = window.setTimeout(() => {
          renderDebounce.current = null;
          if (renderInFlight.current) return;
          void runRenderRef.current();
        }, 0);
      } else if (!completed) {
        pendingRerender.current = false;
        clearRenderDebounce();
      }
    }
  }, [buffer, clearRenderDebounce, file, selected, stopPlayback]);

  useEffect(() => {
    runRenderRef.current = runRender;
  }, [runRender]);

  // Finder 5: a loaded file gets the default Slowed + Reverb mix immediately, so
  // the visitor hears a slowed version without pressing anything (competitors'
  // instant preview). Later setting changes render only on demand.
  const autoRenderDone = useRef(false);
  useEffect(() => {
    if (!buffer || !file) {
      autoRenderDone.current = false;
      return;
    }
    if (autoRenderDone.current || phase !== "idle") return;
    autoRenderDone.current = true;
    void runRender();
  }, [buffer, file, phase, runRender]);

  useEffect(() => {
    if (rendered) return () => URL.revokeObjectURL(rendered.url);
  }, [rendered]);

  const ready = phase === "ready" && rendered;

  // A settings change may replace a playing mix, never an original audition.
  const resumeMix = useRef(false);
  useEffect(() => {
    if (current.current?.who !== "mix" && !resumeMix.current) {
      // Never start a parallel render: while a render/decode is busy, debounce
      // and queue one follow-up for the active pass to finish first.
      if (busy || renderInFlight.current) queueSettingsRender();
      return;
    }
    pause();
    resumeMix.current = true;
    queueSettingsRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pitchFollows, speed, wet]);

  useEffect(() => {
    if (!ready || !resumeMix.current) return;
    resumeMix.current = false;
    if (!current.current) play("mix");
  }, [ready, play]);

  // Finding 4: report the first loaded file so the home page can reveal the batch tool.
  const reportedRef = useRef(false);
  useEffect(() => {
    if (!buffer || reportedRef.current) return;
    reportedRef.current = true;
    onFileLoaded?.();
  }, [buffer, onFileLoaded]);

  const resetAll = () => {
    const def = t.presets[0];
    setSpeed(def ? def.speed : 0.85);
    setWet(def ? def.wet : 55);
    setPitchFollows(true);
  };

  const total = audition === "mix" && rendered ? rendered.tailEnd : (buffer?.duration ?? 0);
  const notReadyLabel = !file ? t.notReadyNoFile : t.notReadyPress;
  // Live readouts beside the speed slider: the semitone shift the speed makes
  // (none when the pitch is kept) and the track's new length.
  const semitones = pitchFollows ? 12 * Math.log2(speed) : 0;
  const newLength = buffer ? buffer.duration / speed : 0;


  return (
    <div className="tool-card" data-tool="mix" data-capability="mix" data-operation="mix" data-phase={phase} data-state={viaExample ? "sample" : busy ? "working" : error ? "error" : ready ? "result" : "idle"} data-error={error ? phase : undefined}>
      {/* input */}
      <div className="tool-row">
        <label
          className={`dropzone${dragOver ? " is-dragover" : ""}`}
          data-shipsite-drop="track"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer.files[0];
            if (dropped) void loadFile(dropped, "drop");
          }}
        >
          <span className="drop-title" aria-hidden="true">＋</span>
          <span className="drop-text">{pending ? pending.chosen.name : file ? file.name : "Click to choose or drop an audio file here"}</span>
          <span className="drop-meta">{pending ? `${(pending.chosen.size / 1048576).toFixed(1)} MB` : file ? `${formatTime(file.seconds)} · ${(file.size / 1048576).toFixed(1)} MB` : t.formatHint}</span>
          <input
            ref={inputRef}
            type="file"
            name="track"
            accept="audio/*"
            data-tool-input="audio"
            data-shipsite-file-input
            aria-label={t.fileAria}
            className="visually-hidden-input"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.currentTarget.value = "";
              if (chosen) void loadFile(chosen);
            }}
          />
          <span className="btn choose-btn">{t.chooseFile}</span>
        </label>
        <div className="input-side">
          <div role="status" aria-atomic="true">
            {(busy || ready) && (
              <div className="progress-block" data-shipsite-progress data-shipsite-stage={phase}>
                <strong>{phase === "decoding" ? `Reading ${pending?.chosen.name} on this device…` :
                  phase === "rendering" ? "Rendering your mix…" :
                  phase === "encoding" ? "Preparing WAV…" : "WAV ready to download"}</strong>
                {busy && <progress aria-label="Processing audio" />}
              </div>
            )}
          </div>
          {phase === "error" && rendered && (
            <a href={rendered.url} download={rendered.name}>Download previous WAV: {rendered.name}</a>
          )}
          {buffer && (<button
              type="button"
              className="btn play-btn"
              data-shipsite-play="original"
              onClick={() => {
                if (session?.who === "original") pause();
                else play("original");
              }}
            >
              <span aria-hidden="true">{session?.who === "original" ? "❚❚" : "▶"}</span>{" "}
              {session?.who === "original" ? "Pause original" : "Play original"}
            </button>)}
          {repeats && (
            <p className="format-hint">Short clip — both previews repeat until paused. The mix plays its full tail each time. Downloads play once.</p>
          )}
          {playError && (
            <p className="form-error" role="alert" data-shipsite-error>
              {playError}{" "}
              <button type="button" className="btn-quiet" onClick={() => play(audition)}>
                {t.tryAgain}
              </button>
            </p>
          )}
          {file && <p className="format-hint">{t.formatHint}</p>}
          {error && (
            <p className="form-error" role="alert" data-shipsite-error>
              {error}{" "}
              <button
                type="button"
                className="btn-quiet"
                data-shipsite-retry={!pending && buffer ? "render" : "file"}
                onClick={() => {
                  if (pending) void loadFile(pending.chosen, pending.via);
                  else if (buffer) void runRender();
                  else inputRef.current?.click();
                }}
              >
                {pending ? t.tryAgain : buffer ? t.retryRender : t.rePick}
              </button>
            </p>
          )}
        </div>
      </div>

      {/* sample: a demo interaction, kept apart from the visitor's own file actions */}
      {(!file || viaExample) && <div className="tool-sample" data-shipsite-sample data-product-demo="public-sample">
        <span className="tool-sample-label">{t.sampleLabel}</span>
        <button
          type="button"
          className="btn-quiet"
          data-shipsite-example="come-up-for-air"
          data-shipsite-sample
          data-demo-sample
          onClick={() => {
            const before = renderAbort.current;
            void fetch("/examples/come-up-for-air.mp3")
              .then((res) => { if (!res.ok) throw Error(); return res.blob(); })
              .then((blob) => { if (before === renderAbort.current) return loadFile(new File([blob], "come-up-for-air.mp3", { type: "audio/mpeg" }), "example"); })
              .catch(() => { if (before === renderAbort.current) setError(t.errorUnreadable); });
          }}
        >
          {t.listenExample}
        </button>
        {/* The sample's output is always visible so the demo can be verified
            without pressing anything: the example's known answer first (labelled
            as example output, never as the visitor's own result), then the real
            rendered file once the example has run. */}
        <p className={`tool-sample-result${viaExample && rendered ? "" : " is-expected"}`} data-demo-result role="status">
          {viaExample && rendered
            ? `Sample result: ${rendered.name} — ${rendered.speed.toFixed(2)}× speed, reverb ${Math.round(rendered.wet)}%, ${(rendered.bytes / 1048576).toFixed(1)} MB WAV ready to play and download.`
            : `Example output: come-up-for-air-slowed-reverb.wav — ${speed.toFixed(2)}× speed, ${Math.round(wet)}% reverb — a WAV you can play and download once the example runs.`}
        </p>
      </div>}

      {/* settings */}
      <div className="tool-settings">
        <div className="setting">
          <label htmlFor="speed-range">{t.speedLabel}</label>
          <input
            id="speed-range"
            type="range"
            min={MIN_SPEED}
            max={MAX_SPEED}
            step={0.01}
            value={speed}
            data-tool-input="speed"
            data-shipsite-param="speed"
            aria-label={t.speedLabel}
            onChange={(e) => setSpeed(Number(e.target.value))}
          />
          <output htmlFor="speed-range" className="setting-value">
            {speed.toFixed(2)}×
            <span className="setting-live" data-shipsite-readout="speed">
              {" · "}
              {t.semitonesLabel} {semitones.toFixed(1)}
              {buffer ? ` · ${t.newLengthLabel} ${formatTime(newLength)}` : ""}
            </span>
          </output>
        </div>
        <div className="setting">
          <label htmlFor="wet-range">{t.reverbLabel}</label>
          <input
            id="wet-range"
            type="range"
            min={0}
            max={100}
            step={1}
            value={wet}
            data-tool-input="reverb"
            data-shipsite-param="wet"
            aria-label={t.reverbLabel}
            onChange={(e) => setWet(Number(e.target.value))}
          />
          <output htmlFor="wet-range" className="setting-value">{wet}%</output>
        </div>
        <details className="tool-more">
          <summary>{t.moreOptions}</summary>
        <div className="setting presets">
          <span className="presets-label">{t.presetsLabel}</span>
          <div className="preset-row">
            {t.presets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`chip${speed === p.speed && wet === p.wet ? " chip-on" : ""}`}
                data-shipsite-preset={p.id}
                aria-pressed={speed === p.speed && wet === p.wet}
                onClick={() => {
                  setSpeed(p.speed);
                  setWet(p.wet);
                }}
              >
                <span className="chip-name">{p.name}</span>
                <span className="preset-params">
                  {p.speed.toFixed(2)}× · {p.wet}%
                </span>
              </button>
            ))}
            <button type="button" className="btn-quiet" data-shipsite-action="reset" onClick={resetAll}>
              {t.resetButton}
            </button>
          </div>
        </div>
        <div className="pitch-row">
          <label className="pitch-toggle">
            <input
              type="checkbox"
              checked={pitchFollows}
              data-tool-input="pitch-follows"
              data-shipsite-param="pitch-follows"
              onChange={(e) => setPitchFollows(e.target.checked)}
            />
            <span>{t.pitchFollows}</span>
          </label>
        </div>
        </details>
      </div>

      {/* one-line result summary: visible from file load, before the render lands */}
      {buffer && <p className="mix-summary" data-tool-summary data-shipsite-summary>
        {t.summaryTemplate
          .replace("{speed}", speed.toFixed(2))
          .replace("{semitones}", Math.abs(semitones) < 0.05 ? t.noShift : `${semitones > 0 ? "+" : "−"}${Math.abs(semitones).toFixed(1)}`)
          .replace("{length}", buffer ? formatTime(newLength) : "—")}
      </p>}

      {/* primary action */}
      <button
        type="button"
        className="btn btn-primary render-btn"
        data-tool-primary
        data-shipsite-primary
        data-shipsite-action="render"
        aria-disabled={!buffer || busy}
        aria-busy={busy}
        onClick={() => {
          if (!buffer) {
            inputRef.current?.click();
            return;
          }
          if (!busy) void runRender();
        }}
      >
        {busy ? t.workingLabel : buffer ? t.renderLabel : notReadyLabel}
      </button>

      {/* result */}
      {ready && rendered && (
        <div className="result" data-final data-tool-output="mix" data-shipsite-result data-state="ready">
          <div className="result-head">
            <button
              type="button"
              className="btn btn-primary play-btn"
              data-shipsite-play="mix"
              aria-label={session?.who === "mix" ? "Pause" : t.playLabel}
              onClick={() => {
                if (session?.who === "mix") pause();
                else play("mix");
              }}
            >
              <span aria-hidden="true">{session?.who === "mix" ? "❚❚" : "▶"}</span>{" "}
              <span>{session?.who === "mix" ? "Pause" : t.playLabel}</span>
            </button>
            <span className="result-time">{formatTime(position)} / {formatTime(total)}</span>
          </div>
          <Waveform
            rendered={audition === "mix" ? rendered : { ...rendered, buffer: buffer!, dryEnd: buffer!.duration, tailEnd: buffer!.duration }}
            position={position}
            onSeek={seek}
            ariaLabel={t.waveAria}
            dryEndLabel={t.dryEndLabel}
            tailEndLabel={t.tailEndLabel}
          />
          <input
            type="range"
            className="seek-range"
            min={0}
            max={Math.max(total, 0.1)}
            step={0.05}
            value={Math.min(position, total)}
            aria-label={t.seekLabel}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <div className="result-foot">
            <a
              className="btn btn-primary download-btn"
              data-shipsite-download="wav"
              data-shipsite-name={rendered.name}
              href={rendered.url}
              download={rendered.name}
              onClick={() => {
                setDownloadRequest(previous => ({ url: rendered.url, count: previous.count + 1 }));
                if (!viaExample) track("export", { mode: "single" });
                if (!viaExample && auditionFlag.current && !previewExportFlag.current) {
                  previewExportFlag.current = true;
                  track("previewed_export");
                }
              }}
            >
              ⬇ {t.downloadWav} · {(rendered.bytes / 1048576).toFixed(1)} MB
            </a>
            <p role="status">
              {downloadRequest.url === rendered.url
                ? <span key={downloadRequest.count}>WAV download requested. Check your browser’s downloads or click again to retry.</span>
                : "This WAV is free. No Pro plan needed."}
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => { pause(); setRendered(null); setPhase("idle"); }}
            >
              {t.redoLabel}
            </button>
          </div>
        </div>
      )}
      {ready && (
        <div
          className="result-offer"
        >
          <OfferCard moment="result" offer={RESULT_OFFER} title={RESULT_TITLE} bullets={RESULT_BULLETS} />
        </div>
      )}
    </div>
  );
}

export function BatchMixTool({ t }: { t: MixStrings }) {
  const batchRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [speed, setSpeed] = useState(0.85);
  const [wet, setWet] = useState(55);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [results, setResults] = useState<{ name: string; url: string; bytes: number; duration: number; dryEnd: number; tailEnd: number }[]>([]);

  const [error, setError] = useState("");
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const sourceRef = useRef<HTMLAudioElement | null>(null);
  // The batch task's own measurement flags: first adjusted audition, whether a
  // result was auditioned before its export, and that export once counted.
  const batchPreviewFlag = useRef(false);
  const batchAuditionFlag = useRef(false);
  const batchPreviewExportFlag = useRef(false);
  const batchDecodeFlag = useRef(false);

  const stopPlayback = useCallback(() => {
    if (sourceRef.current) {
      try {
        sourceRef.current.pause();
      } catch {
        /* already stopped */
      }
      sourceRef.current = null;
    }
    setPlayingIndex(null);
  }, []);

  useEffect(() => stopPlayback, [stopPlayback]);

  const playRow = useCallback(
    async (index: number) => {
      stopPlayback();
      const row = results[index];
      if (!row) return;
      const src = new Audio(row.url);
      src.onended = () => { if (sourceRef.current === src) stopPlayback(); };
      sourceRef.current = src;
      setPlayingIndex(index);
      try { await src.play(); } catch {
        if (sourceRef.current === src) {
          stopPlayback();
          setError("Allow audio and try playback again, or download the WAV.");
        }
        return;
      }
      if (!batchPreviewFlag.current) {
        batchPreviewFlag.current = true;
        track("adjusted_preview");
      }
      batchAuditionFlag.current = true;
    },
    [results, stopPlayback],
  );

  const runBatch = useCallback(async () => {
    if (!files.length) return;
    stopPlayback();
    setBusy(true);
    setError("");
    setResults([]);
    setDone(0);
    const out: typeof results = [];
    batchPreviewFlag.current = false;
    batchAuditionFlag.current = false;
    batchPreviewExportFlag.current = false;
    batchDecodeFlag.current = false;
    let stage: "decode" | "render" | "encode" = "decode";
    let currentFile = "";
    try {
      for (const file of files) {
        currentFile = file.name;
        const decoded = await readTrack(file);
        if (!batchDecodeFlag.current) {
          batchDecodeFlag.current = true;
          track("decode_success");
        }
        stage = "render";
        const rendered = await renderMix(decoded, speed, wet);
        stage = "encode";
        const blob = encodeWav(rendered);
        stage = "decode";
        out.push({
          name: `${stemOf(file.name)}-slowed-reverb.wav`,
          url: URL.createObjectURL(blob),
          bytes: blob.size,
          duration: rendered.duration,
          dryEnd: decoded.duration / speed,
          tailEnd: rendered.duration,
        });
        setResults([...out]);
        setDone(out.length);
      }
    } catch {
      setError(
        stage === "decode"
          ? t.errorBatchDecode.replace("{file}", currentFile)
          : stage === "encode"
            ? t.errorBatchEncode.replace("{file}", currentFile)
            : t.errorBatchRender.replace("{file}", currentFile),
      );
    }
    setBusy(false);
  }, [files, speed, stopPlayback, t.errorBatchDecode, t.errorBatchEncode, t.errorBatchRender, wet]);

  return (
    <div className="tool-card batch-card" data-tool="batch" data-capability="batch" data-operation="batch" data-state={busy ? "working" : error ? "error" : results.length ? "result" : "idle"} data-error={error ? "batch" : undefined}>
      <div className="tool-row">
        <label
          className="dropzone dropzone-batch"
          data-shipsite-drop="tracks"
        >
          <span className="drop-title" aria-hidden="true">＋</span>
          <span className="drop-text">{files.length ? t.batchLoaded.replace("{n}", String(files.length)) : t.batchEmpty}</span>
          <span className="drop-meta">{t.batchHint}</span>
          <input
            ref={batchRef}
            type="file"
            name="tracks"
            accept="audio/*"
            multiple
            data-tool-input="tracks"
            data-shipsite-file-input
            aria-label={t.batchAria}
            className="visually-hidden-input"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              setFiles(picked);
              setResults([]);
              setDone(0);
            }}
          />
          <span className="btn choose-btn">{t.batchChoose}</span>
        </label>
      </div>
      <div className="tool-settings">
        <div className="setting">
          <label htmlFor="batch-speed">{t.speedLabel}</label>
          <input
            id="batch-speed"
            type="range"
            min={MIN_SPEED}
            max={MAX_SPEED}
            step={0.01}
            value={speed}
            data-tool-input="speed"
            data-shipsite-param="speed"
            aria-label={t.speedLabel}
            onChange={(e) => setSpeed(Number(e.target.value))}
          />
          <output htmlFor="batch-speed" className="setting-value">{speed.toFixed(2)}×</output>
        </div>
        <div className="setting">
          <label htmlFor="batch-wet">{t.reverbLabel}</label>
          <input
            id="batch-wet"
            type="range"
            min={0}
            max={100}
            step={1}
            value={wet}
            data-tool-input="reverb"
            data-shipsite-param="wet"
            aria-label={t.reverbLabel}
            onChange={(e) => setWet(Number(e.target.value))}
          />
          <output htmlFor="batch-wet" className="setting-value">{wet}%</output>
        </div>
      </div>
      <button
        type="button"
        className="btn btn-primary render-btn"
        data-tool-primary
        data-shipsite-primary
        data-shipsite-action="render-batch"
        aria-disabled={!files.length || busy}
        aria-busy={busy}
        onClick={() => {
          if (!files.length) { document.querySelector<HTMLInputElement>('[data-tool-input="tracks"]')?.click(); return; }
          if (!busy) void runBatch();
        }}
      >
        {busy ? t.batchWorking.replace("{done}", String(done + 1)).replace("{total}", String(files.length)) : files.length ? t.batchRender : t.notReadyNoFile}
      </button>
      {error && (
        <p className="form-error" role="alert" data-shipsite-error>
          {error}{" "}
          <button
            type="button"
            className="btn-quiet"
            data-shipsite-retry={files.length ? "batch" : "file"}
            onClick={() => {
              if (files.length) void runBatch();
              else batchRef.current?.click();
            }}
          >
            {files.length ? t.retryRender : t.rePick}
          </button>
        </p>
      )}
      {results.length > 0 && (
        <ul className="batch-results" data-batch data-tool-output="batch" data-state={busy ? "rendering" : "ready"}>
          {results.map((row, i) => (
            <li key={`${i}-${row.name}`} className="batch-row" data-shipsite-result-row={i + 1} data-shipsite-index={i + 1} data-state="ready">
              <button
                type="button"
                className="btn btn-primary row-play"
                data-shipsite-play={i + 1}
                aria-label={playingIndex === i ? t.pauseLabel : t.playLabel}
                onClick={() => {
                  if (playingIndex === i) stopPlayback();
                  else void playRow(i);
                }}
              >
                {playingIndex === i ? "❚❚" : "▶"}
              </button>
              <span className="batch-name">{row.name}</span>
              <span className="batch-meta">
                {t.dryEndLabel} {formatTime(row.dryEnd)} · {t.tailEndLabel} {formatTime(row.tailEnd)}
              </span>
              <a
                className="btn"
                data-wav={i + 1}
                data-shipsite-download="wav"
                data-shipsite-name={row.name}
                data-shipsite-index={i + 1}
                href={row.url}
                download={row.name}
                onClick={() => {
                  track("export", { mode: "batch" });
                  if (batchAuditionFlag.current && !batchPreviewExportFlag.current) {
                    batchPreviewExportFlag.current = true;
                    track("previewed_export");
                  }
                }}
              >
                ⬇ WAV
              </a>
            </li>
          ))}
        </ul>
      )}
      {results.length > 0 && !busy && (
        <div
          className="result-offer"
        >
          <OfferCard moment="export" offer={RESULT_OFFER} title={BATCH_TITLE} bullets={RESULT_BULLETS} />
        </div>
      )}
    </div>
  );
}
