import type { TalkLanguage } from "@/types/api";

export const LANGUAGE_TO_LOCALE: Record<TalkLanguage, string> = {
  English: "en-IN",
  Telugu: "te-IN",
  Hindi: "hi-IN",
  Tamil: "ta-IN",
};

interface BrowserSpeechRecognitionResultEvent {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return typeof window !== "undefined" && getRecognitionConstructor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.speechSynthesis) &&
    typeof window.speechSynthesis.speak === "function" &&
    typeof window.SpeechSynthesisUtterance !== "undefined"
  );
}

export function cleanSpeechText(rawText: string): string {
  return rawText.replace(/^\[Demo Fallback[^\]]*\]\s*/i, "").trim();
}

export function findMatchingVoice(
  language: TalkLanguage,
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const targetLocale = LANGUAGE_TO_LOCALE[language].toLowerCase();
  const baseCode = targetLocale.split("-")[0];

  return (
    voices.find((v) => v.lang.toLowerCase() === targetLocale) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(`${baseCode}-`)) ||
    voices.find((v) => v.lang.toLowerCase() === baseCode) ||
    null
  );
}

export function getPreferredVoice(language: TalkLanguage): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported() || typeof window.speechSynthesis.getVoices !== "function") {
    return null;
  }
  return findMatchingVoice(language, window.speechSynthesis.getVoices());
}

/** Wait for browser SpeechSynthesis voices to populate (fires voiceschanged in Chrome). */
export async function loadSpeechVoices(timeoutMs = 1200): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSynthesisSupported() || typeof window.speechSynthesis.getVoices !== "function") {
    return [];
  }
  const synth = window.speechSynthesis;
  const initial = synth.getVoices();
  if (initial.length > 0) {
    return initial;
  }

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.("voiceschanged", onVoicesChanged);
      resolve(synth.getVoices());
    };
    const onVoicesChanged = () => finish();
    synth.addEventListener?.("voiceschanged", onVoicesChanged);
    window.setTimeout(finish, timeoutMs);
  });
}

export function startSpeechCapture(
  language: TalkLanguage,
  callbacks: {
    onTranscript: (text: string) => void;
    onError: (message: string) => void;
    onEnd: () => void;
  }
): (() => void) | null {
  const RecognitionCtor = getRecognitionConstructor();
  if (!RecognitionCtor) {
    callbacks.onError(
      "Speech Recognition Unavailable in this browser. Use manual text entry below."
    );
    callbacks.onEnd();
    return null;
  }

  let finished = false;
  const finishOnce = () => {
    if (!finished) {
      finished = true;
      callbacks.onEnd();
    }
  };

  try {
    const recognition = new RecognitionCtor();
    recognition.lang = LANGUAGE_TO_LOCALE[language];
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() || "";
      if (transcript) {
        callbacks.onTranscript(transcript);
      } else {
        callbacks.onError("No clear speech was detected. Please try speaking again or type manually.");
      }
    };

    recognition.onerror = (event) => {
      const errorMap: Record<string, string> = {
        "not-allowed": "Microphone permission denied. Allow microphone access or type manually.",
        "service-not-allowed": "Speech recognition permission blocked by browser settings.",
        "audio-capture": "No microphone hardware detected. Please type manually.",
        "no-speech": "No speech detected before timeout. Tap the microphone and speak again.",
        network: "Browser speech recognition network service unavailable. Try typing manually.",
        aborted: "Speech recording stopped.",
      };
      callbacks.onError(
        errorMap[event.error] ||
          `Speech capture error (${event.error}). Use manual text entry instead.`
      );
      finishOnce();
    };

    recognition.onend = () => {
      finishOnce();
    };

    recognition.start();
    return () => {
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      finishOnce();
    };
  } catch {
    callbacks.onError(
      "Could not start microphone speech capture. Please type your message manually."
    );
    finishOnce();
    return null;
  }
}

export async function speakWithBrowserSpeech(
  rawText: string,
  language: TalkLanguage,
  callbacks: {
    onStart?: (voiceLabel: string) => void;
    onPause?: () => void;
    onResume?: () => void;
    onEnd?: () => void;
    onError: (reason: string) => void;
  }
): Promise<boolean> {
  if (!isSpeechSynthesisSupported()) {
    callbacks.onError("Browser SpeechSynthesis is unavailable on this device.");
    return false;
  }
  const clean = cleanSpeechText(rawText);
  if (!clean) {
    callbacks.onError("No text available to speak.");
    return false;
  }

  const voices = await loadSpeechVoices();
  const matchedVoice = findMatchingVoice(language, voices);
  if (!matchedVoice) {
    callbacks.onError(
      `${language} (${LANGUAGE_TO_LOCALE[language]}) voice is not installed on this browser or OS.`
    );
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = LANGUAGE_TO_LOCALE[language];
    utterance.voice = matchedVoice;
    utterance.rate = 0.92;

    utterance.onstart = () => callbacks.onStart?.(matchedVoice.name || matchedVoice.lang);
    utterance.onpause = () => callbacks.onPause?.();
    utterance.onresume = () => callbacks.onResume?.();
    utterance.onend = () => callbacks.onEnd?.();
    utterance.onerror = () => {
      callbacks.onError(
        `Browser voice playback failed for ${language} (${LANGUAGE_TO_LOCALE[language]}).`
      );
    };
    synth.speak(utterance);
    return true;
  } catch {
    callbacks.onError("Browser speech synthesis threw an error.");
    return false;
  }
}

export function speakText(
  rawText: string,
  language: TalkLanguage,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (reason: string) => void;
  }
): boolean {
  if (!isSpeechSynthesisSupported()) {
    callbacks?.onError?.("Audio Playback Unavailable in this browser.");
    return false;
  }
  const clean = cleanSpeechText(rawText);
  if (!clean) {
    callbacks?.onError?.("No text available to speak.");
    return false;
  }
  const matchedVoice = getPreferredVoice(language);
  if (!matchedVoice) {
    callbacks?.onError?.(
      `${language} (${LANGUAGE_TO_LOCALE[language]}) voice is unavailable in this browser.`
    );
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = LANGUAGE_TO_LOCALE[language];
    utterance.voice = matchedVoice;
    utterance.rate = 0.92;
    if (callbacks?.onStart) {
      utterance.onstart = () => callbacks.onStart?.();
    }
    if (callbacks?.onEnd) {
      utterance.onend = () => callbacks.onEnd?.();
    }
    utterance.onerror = () => {
      callbacks?.onError?.("Audio Playback Unavailable for this voice or device.");
    };
    synth.speak(utterance);
    return true;
  } catch {
    callbacks?.onError?.("Audio Playback Unavailable in this browser.");
    return false;
  }
}
