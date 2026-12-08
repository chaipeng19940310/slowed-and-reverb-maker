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
  rePick: string;
  errorUnreadable: string;
  errorTooLarge: string;
  errorRender: string;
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
};

const primary = {
  skipToContent: "Skip to the tool",
  brandTitle: "Slowed and Reverb Maker",
  signIn: "Sign in with Google",
  menuLabel: "Menu",

  chooseFile: "Choose file",
  fileAria: "Choose the audio file to slow down",
  dropEmpty: "Drop your audio file here",
  formatHint: "WAV or MP3, up to 100 MB",
  listenExample: "Load the example track",
  rePick: "Choose another file",
  errorUnreadable: "This file could not be read.",
  errorTooLarge: "That file is over 100 MB. Choose a shorter or more compressed copy.",
  errorRender: "Rendering failed on this device. Try a shorter section or reload the page.",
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
    { id: "night-drive", name: "Night Drive", speed: 0.8, wet: 55 },
    { id: "tape-bedroom", name: "Tape Bedroom", speed: 0.85, wet: 40 },
    { id: "cathedral-hall", name: "Cathedral Hall", speed: 0.72, wet: 85 },
  ],
  paramsTemplate: "{speed}× speed · {wet}% reverb",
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
  errorUnreadable: primary.errorUnreadable,
  errorTooLarge: primary.errorTooLarge,
  errorRender: primary.errorRender,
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
};

const languages: Record<string, UiStrings> = { en };

export type UiStrings = MixStrings & typeof chromeStrings & { brandTitle: string; skipToContent: string; menuLabel: string };

export function uiStringsFor(language: string): UiStrings {
  return languages[language] ?? en;
}

export function formatUsd(amount: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}
