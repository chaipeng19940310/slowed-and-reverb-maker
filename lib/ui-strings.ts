// The words the site's own code writes for a visitor: tool labels, states,
// errors and chrome. Page copy lives in content/*.json. A client tool receives
// these as props (uiStringsFor) and never imports lib/site-config.

export type MixPreset = { id: string; name: string; speed: number; wet: number };

export type MixStrings = {
  chooseFile: string;
  fileAria: string;
  dropEmpty: string;
  formatHint: string;
  listenExample: string;
  sampleLabel: string;
  rePick: string;
  retryRender: string;
  errorUnreadable: string;
  errorRender: string;
  errorEncode: string;
  errorBatchDecode: string;
  errorBatchRender: string;
  errorBatchEncode: string;
  tryAgain: string;
  notReadyNoFile: string;
  notReadyPress: string;
  workingLabel: string;
  workingTitle: string;
  progressAria: string;
  stageRead: string;
  stageRender: string;
  stageEncode: string;
  stageReady: string;
  speedLabel: string;
  reverbLabel: string;
  presetsLabel: string;
  presets: readonly MixPreset[];
  auditionAria: string;
  paramsTemplate: string;
  resetButton: string;
  renderLabel: string;
  downloadWav: string;
  redoLabel: string;
  playLabel: string;
  pauseLabel: string;
  seekLabel: string;
  waveAria: string;
  dryEndLabel: string;
  tailEndLabel: string;
  mixAudition: string;
  originalAudition: string;
  batchChoose: string;
  batchAria: string;
  batchHint: string;
  batchEmpty: string;
  batchLoaded: string;
  batchRender: string;
  batchWorking: string;
  batchStage: string;
  batchEncoding: string;
  pitchFollows: string;
  pitchHint: string;
  pitchFixed: string;
  semitonesLabel: string;
  newLengthLabel: string;
  summaryTemplate: string;
  adjustHint: string;
  moreOptions: string;
  fewerOptions: string;
  previewStops: string;
  presetParamsTemplate: string;
  noShift: string;
};

const primary = {
  questionsTitle: "Mixing questions",
  skipToContent: "Skip to the tool",
  brandTitle: "Slowed and Reverb Maker",
  signIn: "Sign in with Google",
  menuLabel: "Menu",

  chooseFile: "Choose file",
  fileAria: "Choose the audio file to slow down",
  dropEmpty: "Drop your audio file here",
  formatHint: "WAV or MP3",
  listenExample: "Load the example track",
  sampleLabel: "See it work first — the example loads, renders and downloads like your own file:",
  rePick: "Choose another file",
  retryRender: "Try the mix again",
  errorUnreadable: "This file could not be decoded — it may be corrupted or still syncing; try downloading it fully first, then pick it again.",
  errorRender: "Rendering failed on this device. Your file and settings are kept — try the mix again, or try a shorter file.",
  errorEncode: "The WAV could not be encoded on this device. Your file and settings are kept — try the mix again.",
  errorBatchDecode: "Could not read {file} — it may be corrupted or still syncing. Try downloading it fully first, then add it again. The mixes finished before it are kept.",
  errorBatchRender: "Rendering failed on {file}. Your files and settings are kept — try the batch again.",
  errorBatchEncode: "Could not encode {file} to WAV. Your files and settings are kept — try the batch again.",
  tryAgain: "Try again",
  notReadyNoFile: "Add an audio file",
  notReadyPress: "Choose a readable file",
  workingLabel: "Rendering…",
  workingTitle: "Rendering the reverb tail",
  progressAria: "Whole job progress",
  stageRead: "Read",
  stageRender: "Render",
  stageEncode: "Encode",
  stageReady: "Ready",
  speedLabel: "Speed",
  reverbLabel: "Reverb amount",
  presetsLabel: "Presets",
  presets: [
    { id: "slowed-reverb", name: "Slowed + Reverb", speed: 0.85, wet: 55 },
    { id: "sped-up", name: "Sped up", speed: 1.2, wet: 0 },
    { id: "nightcore", name: "Nightcore", speed: 1.3, wet: 10 },
  ],
  paramsTemplate: "{speed}× · {wet}% reverb",
  pitchFollows: "Pitch follows speed",
  pitchHint: "On: the mix drops in pitch as it slows. Off: the speed changes, the original pitch stays.",
  pitchFixed: "Pitch held at the original",
  semitonesLabel: "Pitch shift",
  newLengthLabel: "New length",
  summaryTemplate: "{speed}× · {semitones} semitones · new length {length}",
  adjustHint: "Adjust speed and reverb while the mix plays — you hear the change straight away, no re-render.",
  moreOptions: "More options",
  fewerOptions: "Hide options",
  previewStops: "Speed and reverb apply live while the mix plays, and the download renders with exactly what you hear.",
  presetParamsTemplate: "{speed}× · {wet}% reverb",
  noShift: "no shift",
  resetButton: "Reset",
  renderLabel: "Render mix",
  downloadWav: "Download WAV",
  redoLabel: "Try different settings",
  playLabel: "Play mix",
  pauseLabel: "Pause mix",
  seekLabel: "Play position",
  waveAria: "Rendered mix waveform",
  dryEndLabel: "Dry end",
  tailEndLabel: "Tail end",
  mixAudition: "Mix",
  originalAudition: "Original",
  auditionAria: "Original or mix",
  batchChoose: "Choose files",
  batchAria: "Choose audio files to render together",
  batchHint: "Every file gets the same speed and reverb settings, each as its own WAV.",
  batchEmpty: "No files yet",
  batchLoaded: "{n} file(s) ready",
  batchRender: "Render all mixes",
  batchWorking: "Rendering {done} of {total}…",
  batchStage: "Reading and rendering",
  batchEncoding: "Encoding WAVs",
} as const;

const chromeStrings = {
  signIn: "Sign in with Google",
};

const en: UiStrings = {
  ...primary,
  chooseFile: primary.chooseFile,
  fileAria: primary.fileAria,
  dropEmpty: primary.dropEmpty,
  formatHint: primary.formatHint,
  listenExample: primary.listenExample,
  rePick: primary.rePick,
  retryRender: primary.retryRender,
  errorUnreadable: primary.errorUnreadable,
  errorRender: primary.errorRender,
  errorEncode: primary.errorEncode,
  errorBatchDecode: primary.errorBatchDecode,
  errorBatchRender: primary.errorBatchRender,
  errorBatchEncode: primary.errorBatchEncode,
  tryAgain: primary.tryAgain,
  notReadyNoFile: primary.notReadyNoFile,
  notReadyPress: primary.notReadyPress,
  workingLabel: primary.workingLabel,
  workingTitle: primary.workingTitle,
  progressAria: primary.progressAria,
  stageRead: primary.stageRead,
  stageRender: primary.stageRender,
  stageEncode: primary.stageEncode,
  stageReady: primary.stageReady,
  speedLabel: primary.speedLabel,
  reverbLabel: primary.reverbLabel,
  presetsLabel: primary.presetsLabel,
  presets: primary.presets,
  paramsTemplate: primary.paramsTemplate,
  resetButton: primary.resetButton,
  renderLabel: primary.renderLabel,
  downloadWav: primary.downloadWav,
  redoLabel: primary.redoLabel,
  playLabel: primary.playLabel,
  pauseLabel: primary.pauseLabel,
  seekLabel: primary.seekLabel,
  waveAria: primary.waveAria,
  dryEndLabel: primary.dryEndLabel,
  tailEndLabel: primary.tailEndLabel,
  mixAudition: primary.mixAudition,
  originalAudition: primary.originalAudition,
  batchChoose: primary.batchChoose,
  batchAria: primary.batchAria,
  batchHint: primary.batchHint,
  batchEmpty: primary.batchEmpty,
  batchLoaded: primary.batchLoaded,
  batchRender: primary.batchRender,
  batchWorking: primary.batchWorking,
  batchStage: primary.batchStage,
  batchEncoding: primary.batchEncoding,
  pitchFollows: primary.pitchFollows,
  pitchHint: primary.pitchHint,
  pitchFixed: primary.pitchFixed,
  semitonesLabel: primary.semitonesLabel,
  newLengthLabel: primary.newLengthLabel,
  summaryTemplate: primary.summaryTemplate,
  adjustHint: primary.adjustHint,
  moreOptions: primary.moreOptions,
  fewerOptions: primary.fewerOptions,
  previewStops: primary.previewStops,
  presetParamsTemplate: primary.presetParamsTemplate,
  noShift: primary.noShift,
};

const languages: Record<string, UiStrings> = { en };

export type UiStrings = MixStrings & typeof chromeStrings & { questionsTitle: string; brandTitle: string; skipToContent: string; menuLabel: string };

export function uiStringsFor(language: string): UiStrings {
  return languages[language] ?? en;
}

export function formatUsd(amount: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}
