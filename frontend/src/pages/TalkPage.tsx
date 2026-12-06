import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  Check,
  Copy,
  Edit3,
  Flame,
  History,
  Info,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/hooks/useToast";
import { calculateAutoFare } from "@/services/fareService";
import { fetchJourneys } from "@/services/journeyService";
import {
  clearTalkHistory,
  editTalkMessage,
  fetchTalkHistory,
  fetchTalkStatus,
  fetchTalkTtsAudio,
  translateTalkMessage,
} from "@/services/talkService";
import {
  TALK_LANGUAGES,
  type ApiError,
  type FareCalculationResponse,
  type JourneyRecord,
  type TalkDirection,
  type TalkLanguage,
  type TalkMessageRecord,
  type TalkStatusResponse,
  type TalkTranslateResponse,
} from "@/types/api";
import {
  cleanSpeechText,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  LANGUAGE_TO_LOCALE,
  speakWithBrowserSpeech,
  startSpeechCapture,
} from "@/utils/speechBrowser";

interface TravelPhrase {
  english: string;
  tamil: string;
  phonetic: string;
}

const USEFUL_TRAVEL_PHRASES: TravelPhrase[] = [
  {
    english: "Please take me to this location.",
    tamil: "அண்ணா, தயவுசெய்து என்னை இந்த இடத்திற்கு அழைத்துச் செல்லுங்கள்.",
    phonetic: "Anna, thayavuseithu ennai indha idatthirkku azhaithu sellungal.",
  },
  {
    english: "How much is the fare?",
    tamil: "அண்ணா, கட்டணம் எவ்வளவு ஆகும்?",
    phonetic: "Anna, kattanam evvalavu aagum?",
  },
  {
    english: "Please use the meter.",
    tamil: "தயவுசெய்து மீட்டர் போட்டு வாருங்கள்.",
    phonetic: "Thayavuseithu meter pottu vaarungal.",
  },
  {
    english: "Please stop here.",
    tamil: "தயவுசெய்து இங்கே நிறுத்துங்கள்.",
    phonetic: "Thayavuseithu inge nirutthungal.",
  },
  {
    english: "I am going to Chennai Central.",
    tamil: "நான் சென்னை சென்ட்ரல் ரயில் நிலையத்திற்குப் போகிறேன்.",
    phonetic: "Naan Chennai Central rail nilaiyatthirkup pogiren.",
  },
  {
    english: "Please take me to my college.",
    tamil: "தயவுசெய்து என்னை என் கல்லூரிக்கு அழைத்துச் செல்லுங்கள்.",
    phonetic: "Thayavuseithu ennai en kalloorikku azhaithu sellungal.",
  },
  {
    english: "I do not understand Tamil.",
    tamil: "எனக்குத் தமிழ் புரியாது, மன்னிக்கவும்.",
    phonetic: "Enakku Tamil puriyaadhu, mannikkavum.",
  },
  {
    english: "Please wait for a minute.",
    tamil: "தயவுசெய்து ஒரு நிமிடம் காத்திருங்கள்.",
    phonetic: "Thayavuseithu oru nimidam kaatthirungal.",
  },
  {
    english: "Can you give me change?",
    tamil: "உங்களிடம் சில்லறை இருக்கிறதா?",
    phonetic: "Ungalidam sillarai irukkiradhaa?",
  },
  {
    english: "Is this the correct route?",
    tamil: "இது சரியான வழிதானா?",
    phonetic: "Idhu sariyaana vazhidhaanaa?",
  },
];

const QUICK_DRIVER_TAMIL = [
  "250 ரூபாய் ஆகும்",
  "மீட்டர் போட்டு வரலாம்",
  "சில்லறை இல்லை",
];

function formatEstimatedFareTamil(estimatedFare: number, destination?: string): {
  tamil: string;
  phonetic: string;
} {
  const destPart = destination ? ` (${destination})` : "";
  return {
    tamil: `அண்ணா, இந்தப் பயணத்திற்கு${destPart} மதிப்பீட்டு கட்டணம் சுமார் ₹${estimatedFare} ஆகும். நியாயமான கட்டணத்தில் வர முடியுமா?`,
    phonetic: `Anna, indha payanatthirkku madhippeettu kattanam sumaar Rs.${estimatedFare} aagum. Nyaayamaana kattanatthil vara mudiyumaa?`,
  };
}

export function TalkPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const stopCaptureRef = useRef<(() => void) | null>(null);

  const [statusInfo, setStatusInfo] = useState<TalkStatusResponse | null>(null);
  const [history, setHistory] = useState<TalkMessageRecord[]>([]);
  const [studentLang, setStudentLang] = useState<TalkLanguage>("English");

  const [studentInput, setStudentInput] = useState(
    searchParams.get("draft") || ""
  );
  const [driverInput, setDriverInput] = useState("");
  const [recordingFor, setRecordingFor] = useState<TalkDirection | null>(null);

  const [latestStudentResult, setLatestStudentResult] =
    useState<TalkTranslateResponse | null>(null);
  const [latestDriverResult, setLatestDriverResult] =
    useState<TalkTranslateResponse | null>(null);

  const [editingStudentCard, setEditingStudentCard] = useState(false);
  const [editedStudentTamil, setEditedStudentTamil] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [manualFallbackMode, setManualFallbackMode] = useState(false);
  const [manualTamilDraft, setManualTamilDraft] = useState("");

  const [fareQuote, setFareQuote] = useState(
    searchParams.get("quotedFare") || ""
  );
  const [fareDistance, setFareDistance] = useState(
    searchParams.get("distance") || "6.0"
  );
  const [routeDestinationLabel, setRouteDestinationLabel] = useState(
    searchParams.get("destination") || ""
  );
  const [arriveJourney, setArriveJourney] = useState<JourneyRecord | null>(null);
  const [fareResult, setFareResult] = useState<FareCalculationResponse | null>(null);

  const [translatingDir, setTranslatingDir] = useState<TalkDirection | null>(null);
  const [verifyingAi, setVerifyingAi] = useState(false);
  const [checkingFare, setCheckingFare] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);

  const speechInputAvailable = isSpeechRecognitionSupported();
  const speechOutputAvailableInitial = isSpeechSynthesisSupported();
  const [audioPlaybackFailed, setAudioPlaybackFailed] = useState(false);

  // Audio playback controller state & refs (prevents overlapping playback & leaks)
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playbackSeqRef = useRef(0);
  const engineKindRef = useRef<"html_audio" | "browser_speech" | null>(null);

  const [audioPhase, setAudioPhase] = useState<
    "idle" | "loading" | "playing" | "paused" | "error"
  >("idle");
  const [activeAudioTrack, setActiveAudioTrack] = useState<string | null>(null);
  const [activeAudioLanguage, setActiveAudioLanguage] =
    useState<TalkLanguage | null>(null);
  const [activeAudioProvider, setActiveAudioProvider] = useState<string | null>(
    null
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  const lastAudioPayloadRef = useRef<{
    trackKey: string;
    text: string;
    language: TalkLanguage;
  } | null>(null);

  const serverTtsConfigured = statusInfo?.tts_available ?? true;
  const audioAvailable =
    (serverTtsConfigured || speechOutputAvailableInitial) && !audioPlaybackFailed;

  const cleanupCurrentAudio = useCallback(() => {
    playbackSeqRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;

    if (audioElementRef.current) {
      audioElementRef.current.onplaying = null;
      audioElementRef.current.onpause = null;
      audioElementRef.current.onended = null;
      audioElementRef.current.onerror = null;
      try {
        audioElementRef.current.pause();
        audioElementRef.current.src = "";
      } catch {
        // Ignore cleanup errors
      }
      audioElementRef.current = null;
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    if (typeof window !== "undefined" && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors
      }
    }
    engineKindRef.current = null;
  }, []);

  const loadTalkWorkspace = useCallback(async (forceVerify = false) => {
    try {
      const [status, hist] = await Promise.all([
        fetchTalkStatus(forceVerify),
        fetchTalkHistory(),
      ]);
      setStatusInfo(status);
      setHistory(hist);
    } catch (err) {
      setError((err as ApiError).message || "Unable to load TALK workspace.");
    }
  }, []);

  useEffect(() => {
    loadTalkWorkspace();
    // Connect active/latest ARRIVE journey seamlessly when query params are absent
    fetchJourneys()
      .then((journeys) => {
        if (!journeys.length) return;
        const active =
          journeys.find((j) => j.journey_status === "In Progress") || journeys[0];
        setArriveJourney(active);
        if (!searchParams.get("distance") && active.distance_km) {
          setFareDistance(String(active.distance_km));
        }
        if (!searchParams.get("destination") && active.destination_label) {
          setRouteDestinationLabel(active.destination_label);
        }
      })
      .catch(() => {
        // Non-fatal if user has no saved ARRIVE journeys yet
      });

    return () => {
      stopCaptureRef.current?.();
      cleanupCurrentAudio();
    };
  }, [cleanupCurrentAudio, loadTalkWorkspace, searchParams]);

  const handleStopAudio = useCallback(() => {
    cleanupCurrentAudio();
    setAudioPhase("idle");
    setActiveAudioTrack(null);
    setActiveAudioLanguage(null);
    setActiveAudioProvider(null);
  }, [cleanupCurrentAudio]);

  const handlePlayAudio = useCallback(
    async (
      rawText: string,
      language: TalkLanguage,
      trackKey = "general"
    ) => {
      const clean = cleanSpeechText(rawText);
      if (!clean) {
        setAudioPhase("error");
        setAudioError("No translated text available to speak.");
        return;
      }

      cleanupCurrentAudio();
      const mySeq = playbackSeqRef.current;
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      lastAudioPayloadRef.current = { trackKey, text: clean, language };
      setActiveAudioTrack(trackKey);
      setActiveAudioLanguage(language);
      setAudioPhase("loading");
      setAudioError(null);
      setActiveAudioProvider(null);

      const triggerBrowserFallback = async (serverReason: string) => {
        if (playbackSeqRef.current !== mySeq) return;
        engineKindRef.current = "browser_speech";
        const started = await speakWithBrowserSpeech(clean, language, {
          onStart: (voiceName) => {
            if (playbackSeqRef.current !== mySeq) return;
            setAudioPlaybackFailed(false);
            setAudioPhase("playing");
            setActiveAudioProvider(`Device Voice (${voiceName})`);
          },
          onPause: () => {
            if (playbackSeqRef.current !== mySeq) return;
            setAudioPhase("paused");
          },
          onResume: () => {
            if (playbackSeqRef.current !== mySeq) return;
            setAudioPhase("playing");
          },
          onEnd: () => {
            if (playbackSeqRef.current !== mySeq) return;
            engineKindRef.current = null;
            setAudioPhase("idle");
          },
          onError: (browserReason) => {
            if (playbackSeqRef.current !== mySeq) return;
            engineKindRef.current = null;
            setAudioPlaybackFailed(true);
            setAudioPhase("error");
            const combined = `${serverReason} Fallback note: ${browserReason}`;
            setAudioError(combined);
            showToast({
              tone: "warning",
              title: "Audio Playback Unavailable",
              message: combined,
            });
          },
        });
        if (!started && playbackSeqRef.current === mySeq) {
          engineKindRef.current = null;
        }
      };

      try {
        const tts = await fetchTalkTtsAudio(clean, language, controller.signal);
        if (playbackSeqRef.current !== mySeq) return;

        const objectUrl = URL.createObjectURL(tts.blob);
        objectUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        audioElementRef.current = audio;
        engineKindRef.current = "html_audio";
        setActiveAudioProvider(`${tts.locale} · ${tts.provider}`);

        audio.onplaying = () => {
          if (playbackSeqRef.current !== mySeq) return;
          setAudioPlaybackFailed(false);
          setAudioPhase("playing");
        };
        audio.onpause = () => {
          if (playbackSeqRef.current !== mySeq) return;
          if (!audio.ended) {
            setAudioPhase("paused");
          }
        };
        audio.onended = () => {
          if (playbackSeqRef.current !== mySeq) return;
          if (objectUrlRef.current === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrlRef.current = null;
          }
          audioElementRef.current = null;
          engineKindRef.current = null;
          setAudioPhase("idle");
        };
        audio.onerror = () => {
          if (playbackSeqRef.current !== mySeq) return;
          if (objectUrlRef.current === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrlRef.current = null;
          }
          audioElementRef.current = null;
          void triggerBrowserFallback(
            `Browser failed to decode ${language} audio stream.`
          );
        };

        await audio.play();
        if (playbackSeqRef.current === mySeq) {
          setAudioPlaybackFailed(false);
          setAudioPhase("playing");
        }
      } catch (err) {
        if (controller.signal.aborted || playbackSeqRef.current !== mySeq) {
          return;
        }
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
        audioElementRef.current = null;
        const reason =
          err instanceof Error ? err.message : "Server TTS synthesis failed.";
        await triggerBrowserFallback(reason);
      }
    },
    [cleanupCurrentAudio, showToast]
  );

  const handlePauseOrResume = useCallback(async () => {
    if (engineKindRef.current === "html_audio" && audioElementRef.current) {
      if (audioPhase === "playing") {
        audioElementRef.current.pause();
        setAudioPhase("paused");
      } else if (audioPhase === "paused") {
        try {
          await audioElementRef.current.play();
          setAudioPhase("playing");
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Unable to resume audio.";
          setAudioPhase("error");
          setAudioError(msg);
        }
      }
      return;
    }

    if (
      engineKindRef.current === "browser_speech" &&
      typeof window !== "undefined" &&
      window.speechSynthesis
    ) {
      if (audioPhase === "playing") {
        window.speechSynthesis.pause();
        setAudioPhase("paused");
      } else if (audioPhase === "paused") {
        window.speechSynthesis.resume();
        setAudioPhase("playing");
      }
    }
  }, [audioPhase]);

  const handleReplayLastAudio = useCallback(() => {
    const last = lastAudioPayloadRef.current;
    if (!last) return;
    void handlePlayAudio(last.text, last.language, last.trackKey);
  }, [handlePlayAudio]);

  const handleCopyText = async (text: string, label: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        showToast({ tone: "success", title: `${label} copied` });
        return;
      }
      throw new Error("Clipboard unavailable");
    } catch {
      showToast({
        tone: "info",
        title: "Select and copy manually",
        message: text,
      });
    }
  };

  const handleToggleMic = (direction: TalkDirection) => {
    if (recordingFor === direction) {
      stopCaptureRef.current?.();
      stopCaptureRef.current = null;
      setRecordingFor(null);
      return;
    }

    stopCaptureRef.current?.();
    const captureLang: TalkLanguage =
      direction === "student_to_driver" ? studentLang : "Tamil";

    setRecordingFor(direction);
    const stopFn = startSpeechCapture(captureLang, {
      onTranscript: (transcript) => {
        if (direction === "student_to_driver") {
          setStudentInput(transcript);
        } else {
          setDriverInput(transcript);
        }
        showToast({
          tone: "success",
          title: `Captured (${captureLang})`,
          message: transcript,
        });
      },
      onError: (msg) => {
        showToast({
          tone: "warning",
          title: "Speech Recognition",
          message: msg,
        });
      },
      onEnd: () => {
        setRecordingFor(null);
        stopCaptureRef.current = null;
      },
    });

    if (stopFn) {
      stopCaptureRef.current = stopFn;
    } else {
      setRecordingFor(null);
    }
  };

  const handleTranslate = async (
    direction: TalkDirection,
    textOverride?: string,
    manualTranslationOverride?: string
  ) => {
    setError(null);
    const raw =
      textOverride ??
      (direction === "student_to_driver" ? studentInput : driverInput);
    if (!raw.trim()) {
      showToast({
        tone: "warning",
        title: "Enter or speak a message first",
      });
      return;
    }

    const sourceLang: TalkLanguage =
      direction === "student_to_driver" ? studentLang : "Tamil";
    const targetLang: TalkLanguage =
      direction === "student_to_driver" ? "Tamil" : studentLang;

    setTranslatingDir(direction);
    try {
      const response = await translateTalkMessage({
        direction,
        source_language: sourceLang,
        target_language: targetLang,
        text: raw.trim(),
        allow_demo_fallback: true,
        manual_translation: manualTranslationOverride ?? undefined,
      });

      if (direction === "student_to_driver") {
        setLatestStudentResult(response);
        setEditingStudentCard(false);
        setEditedStudentTamil(response.message.translated_text);
      } else {
        setLatestDriverResult(response);
        if (response.detected_fare_amounts.length > 0) {
          setFareQuote(String(response.detected_fare_amounts[0]));
        }
      }
      setManualFallbackMode(false);
      await loadTalkWorkspace();
    } catch (err) {
      const apiErr = err as ApiError;
      const errMsg = apiErr.message || "AI translation failed.";
      setError(errMsg);
      if (direction === "student_to_driver") {
        setManualFallbackMode(true);
      }
      await loadTalkWorkspace();
    } finally {
      setTranslatingDir(null);
    }
  };

  const handleSaveEditedStudentTranslation = async () => {
    if (!latestStudentResult) return;
    const trimmed = editedStudentTamil.trim();
    if (!trimmed) {
      showToast({ tone: "warning", title: "Translation text cannot be empty" });
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await editTalkMessage(latestStudentResult.message.id, trimmed);
      setLatestStudentResult({
        ...latestStudentResult,
        message: updated,
      });
      setEditingStudentCard(false);
      showToast({ tone: "success", title: "Updated Tamil message saved" });
      await loadTalkWorkspace();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not save edit",
        message: (err as ApiError).message,
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUsePhrase = (phrase: TravelPhrase, index: number) => {
    setStudentInput(phrase.english);
    setManualTamilDraft(phrase.tamil);
    void handlePlayAudio(phrase.tamil, "Tamil", `phrase:${index}`);
  };

  const runFareEstimate = async (includeQuoted: boolean) => {
    const distNum = Number(fareDistance);
    if (!fareDistance.trim() || Number.isNaN(distNum) || distNum <= 0 || distNum > 500) {
      showToast({
        tone: "warning",
        title: "Enter a valid trip distance (0.1–500 km)",
      });
      return null;
    }

    let quotedVal: number | null = null;
    if (includeQuoted && fareQuote.trim()) {
      const quoteNum = Number(fareQuote);
      if (Number.isNaN(quoteNum) || quoteNum < 0 || quoteNum > 50000) {
        showToast({
          tone: "warning",
          title: "Enter a valid quoted fare (₹0–₹50,000)",
        });
        return null;
      }
      quotedVal = quoteNum;
    }

    setCheckingFare(true);
    try {
      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(now.getDate()).padStart(2, "0")}`;
      const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes()
      ).padStart(2, "0")}`;

      const calc = await calculateAutoFare({
        distance_km: distNum,
        journey_date: dateStr,
        journey_time: timeStr,
        driver_quoted_fare: quotedVal,
        state: "Tamil Nadu",
      });
      setFareResult(calc);
      return calc;
    } catch (err) {
      showToast({
        tone: "error",
        title: "Fare calculation failed",
        message: (err as ApiError).message,
      });
      return null;
    } finally {
      setCheckingFare(false);
    }
  };

  const handleAskDriverForFare = async () => {
    const phrase = USEFUL_TRAVEL_PHRASES[1]; // "How much is the fare?"
    setStudentInput(phrase.english);
    await handleTranslate("student_to_driver", phrase.english);
  };

  const handleCommunicateEstimatedFareInTamil = async () => {
    const calc = fareResult || (await runFareEstimate(Boolean(fareQuote.trim())));
    if (!calc) return;
    const tamilMsg = formatEstimatedFareTamil(
      calc.estimated_fare,
      routeDestinationLabel || undefined
    );
    setStudentInput(
      `The estimated fare for ${calc.distance_km} km is around ₹${calc.estimated_fare}. Can we agree on a fair fare?`
    );
    await handleTranslate(
      "student_to_driver",
      `The estimated fare for ${calc.distance_km} km is around ₹${calc.estimated_fare}. Can we agree on a fair fare?`,
      tamilMsg.tamil
    );
    void handlePlayAudio(tamilMsg.tamil, "Tamil", "student_card");
  };

  const handleClearHistory = async () => {
    try {
      await clearTalkHistory();
      setHistory([]);
      setClearDialogOpen(false);
      showToast({ tone: "info", title: "Conversation history cleared" });
      await loadTalkWorkspace();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not clear history",
        message: (err as ApiError).message,
      });
    }
  };

  const aiBadgeTone =
    statusInfo?.ai_status === "connected"
      ? "success"
      : statusInfo?.ai_status === "temporarily_unavailable"
      ? "error"
      : "warning";

  const aiBadgeLabel = statusInfo?.status_label || "Checking AI Status...";

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label="TALK · Driver & Student Translator" tone="info" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Driver &amp; Conductor Communication Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Speak or type in English, Telugu, Hindi, or Tamil — communicate clearly with Chennai auto drivers using large readable cards and voice playback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={aiBadgeLabel} tone={aiBadgeTone} withDot />
          <StatusBadge
            label={
              audioAvailable
                ? "Audio Playback Ready"
                : "Audio Playback Unavailable"
            }
            tone={audioAvailable ? "success" : "warning"}
            withDot
          />
          {statusInfo && (
            <StatusBadge
              label={
                statusInfo.daily_limit_enabled
                  ? `Usage: ${statusInfo.used_today}/${statusInfo.daily_limit} today (${statusInfo.usage_date})`
                  : `AI Usage: ${statusInfo.used_today} today`
              }
              tone={statusInfo.quota_exhausted ? "error" : "neutral"}
            />
          )}
          <button
            type="button"
            disabled={verifyingAi}
            onClick={async () => {
              setVerifyingAi(true);
              await loadTalkWorkspace(true);
              setVerifyingAi(false);
            }}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-navy-800 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${verifyingAi ? "animate-spin" : ""}`} />
            Verify AI
          </button>
        </div>
      </div>

      {statusInfo && statusInfo.ai_status !== "connected" && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
            statusInfo.ai_status === "temporarily_unavailable"
              ? "border-rose-200 bg-rose-50/80 text-rose-900"
              : "border-amber-200 bg-amber-50/70 text-amber-900"
          }`}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">
              {statusInfo.status_label}: {statusInfo.notice}
            </p>
            <p>
              Manual Translation Mode and curated Chennai Tamil phrases remain fully usable for direct communication and audio playback.
            </p>
          </div>
        </div>
      )}

      {error && <ErrorState title="TALK service notice" message={error} />}

      {audioPhase !== "idle" && (
        <div
          role="status"
          aria-live="polite"
          className={`flex flex-col justify-between gap-3 rounded-2xl border px-4 py-3 sm:flex-row sm:items-center ${
            audioPhase === "error"
              ? "border-rose-200 bg-rose-50/80 text-rose-900"
              : "border-accent-600/30 bg-accent-50/70 text-navy-900"
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs">
            {audioPhase === "loading" ? (
              <Loader2 className="h-4 w-4 animate-spin text-accent-700" />
            ) : audioPhase === "error" ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            ) : (
              <Volume2
                className={`h-4 w-4 shrink-0 text-accent-700 ${
                  audioPhase === "playing" ? "animate-pulse" : ""
                }`}
              />
            )}
            <div>
              <p className="font-semibold">
                {audioPhase === "loading"
                  ? `Generating ${activeAudioLanguage || "Tamil"} speech (${
                      activeAudioLanguage ? LANGUAGE_TO_LOCALE[activeAudioLanguage] : "ta-IN"
                    })...`
                  : audioPhase === "playing"
                  ? `Playing ${activeAudioLanguage || "Tamil"} Audio (${
                      activeAudioLanguage ? LANGUAGE_TO_LOCALE[activeAudioLanguage] : "ta-IN"
                    })`
                  : audioPhase === "paused"
                  ? `Audio Paused (${
                      activeAudioLanguage ? LANGUAGE_TO_LOCALE[activeAudioLanguage] : "ta-IN"
                    })`
                  : "Audio Playback Unavailable"}
              </p>
              <p className="text-[11px] text-slate-600">
                {audioPhase === "error"
                  ? audioError
                  : activeAudioProvider || "Server Neural TTS"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(audioPhase === "playing" || audioPhase === "paused") && (
              <button
                type="button"
                onClick={handlePauseOrResume}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-slate-50"
              >
                {audioPhase === "playing" ? (
                  <>
                    <Pause className="h-3.5 w-3.5 text-accent-700" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 text-accent-700" />
                    Resume
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleReplayLastAudio}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-accent-600" />
              Replay
            </button>
            <button
              type="button"
              onClick={handleStopAudio}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          </div>
        </div>
      )}

      {manualFallbackMode && (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge label="Manual Translation Mode" tone="warning" withDot />
            <button
              type="button"
              onClick={() => setManualFallbackMode(false)}
              className="text-xs font-semibold text-slate-600 hover:text-navy-900"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-slate-700">
            AI translation was unavailable for your last request. You can enter or adjust Tamil text directly below to show or play aloud to the driver without touching AI quota:
          </p>
          <textarea
            rows={2}
            value={manualTamilDraft}
            onChange={(e) => setManualTamilDraft(e.target.value)}
            placeholder="Enter Tamil message for the driver (or click any quick phrase below)"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-navy-900 focus:border-accent-600 focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <SecondaryButton
              onClick={() =>
                handleTranslate(
                  "student_to_driver",
                  studentInput.trim() || manualTamilDraft.trim(),
                  manualTamilDraft.trim() || undefined
                )
              }
            >
              Save in Manual Mode
            </SecondaryButton>
            {manualTamilDraft.trim() && (
              <SecondaryButton
                onClick={() => handlePlayAudio(manualTamilDraft, "Tamil")}
                leftIcon={<Volume2 className="h-4 w-4 text-accent-600" />}
              >
                Play Manual Tamil Audio
              </SecondaryButton>
            )}
          </div>
        </div>
      )}

      {/* Language & Microphone Selector Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <Languages className="h-5 w-5 text-accent-600" />
          <div>
            <label
              htmlFor="talk-student-language"
              className="block text-sm font-semibold text-navy-900"
            >
              Student Language
            </label>
            <p className="text-xs text-slate-500">
              Driver target language: Spoken Chennai Tamil
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            id="talk-student-language"
            value={studentLang}
            onChange={(e) => setStudentLang(e.target.value as TalkLanguage)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
          >
            {TALK_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          <StatusBadge
            label={
              recordingFor
                ? `Recording (${recordingFor === "student_to_driver" ? studentLang : "Tamil"})`
                : speechInputAvailable
                ? "Mic Ready"
                : "Speech Recognition Unavailable"
            }
            tone={recordingFor ? "error" : speechInputAvailable ? "success" : "warning"}
            withDot
          />
        </div>
      </div>

      {/* Main Bidirectional Conversation Cards */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Student -> Driver */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <StatusBadge label={`Student (${studentLang}) → Driver (Tamil)`} tone="info" />
              <h2 className="mt-2 text-base font-semibold text-navy-900">
                Speak or Type to Driver
              </h2>
            </div>

            <button
              type="button"
              onClick={() => handleToggleMic("student_to_driver")}
              className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                recordingFor === "student_to_driver"
                  ? "bg-rose-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-navy-800 hover:bg-slate-100"
              }`}
            >
              {recordingFor === "student_to_driver" ? (
                <>
                  <MicOff className="h-4 w-4" />
                  Stop Recording
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 text-accent-600" />
                  {speechInputAvailable ? `Speak (${studentLang})` : `Mic Unavailable`}
                </>
              )}
            </button>
          </div>

          <InputField
            label={`Your message (${studentLang})`}
            placeholder="e.g., Please take me to Saveetha University. How much will it cost?"
            value={studentInput}
            onChange={(e) => setStudentInput(e.target.value)}
          />

          <PrimaryButton
            fullWidth
            className="min-h-[48px] text-base"
            loading={translatingDir === "student_to_driver"}
            onClick={() => handleTranslate("student_to_driver")}
            leftIcon={<Send className="h-4 w-4" />}
          >
            Translate to Polite Chennai Tamil
          </PrimaryButton>

          {latestStudentResult && (
            <div className="space-y-3 rounded-2xl border-2 border-accent-600/30 bg-accent-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge
                  label={
                    latestStudentResult.message.translation_mode === "gemini_live"
                      ? "Gemini AI Connected"
                      : latestStudentResult.message.translation_mode === "manual_mode"
                      ? "Manual Translation Mode"
                      : "Manual / Phrasebook Mode"
                  }
                  tone={
                    latestStudentResult.message.translation_mode === "gemini_live"
                      ? "success"
                      : "warning"
                  }
                />
                <span className="text-[11px] font-medium text-slate-500">
                  Show this card to driver
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Original ({latestStudentResult.message.source_language})
                </p>
                <p className="mt-0.5 text-sm text-navy-900">
                  {latestStudentResult.message.original_text}
                </p>
              </div>

              <div className="rounded-xl border border-accent-200 bg-white p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-700">
                  Driver Tamil Display Card
                </p>
                {editingStudentCard ? (
                  <div className="mt-2 space-y-2">
                    <textarea
                      rows={3}
                      aria-label="Edit Tamil translation"
                      value={editedStudentTamil}
                      onChange={(e) => setEditedStudentTamil(e.target.value)}
                      className="w-full rounded-xl border border-accent-400 px-3 py-2 text-base font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-accent-600/30"
                    />
                    <div className="flex flex-wrap gap-2">
                      <PrimaryButton
                        loading={savingEdit}
                        onClick={handleSaveEditedStudentTranslation}
                        leftIcon={<Check className="h-4 w-4" />}
                      >
                        Save Translation
                      </PrimaryButton>
                      <SecondaryButton
                        onClick={() => {
                          setEditingStudentCard(false);
                          setEditedStudentTamil(
                            latestStudentResult.message.translated_text
                          );
                        }}
                        leftIcon={<X className="h-4 w-4" />}
                      >
                        Cancel
                      </SecondaryButton>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-1 text-lg font-bold leading-relaxed text-navy-900 sm:text-xl">
                      {latestStudentResult.message.translated_text}
                    </p>
                    {latestStudentResult.message.phonetic_text && (
                      <p className="mt-1.5 text-xs italic text-slate-600">
                        Pronunciation: {latestStudentResult.message.phonetic_text}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {activeAudioTrack === "student_card" &&
                (audioPhase === "playing" || audioPhase === "paused") ? (
                  <button
                    type="button"
                    onClick={handlePauseOrResume}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    {audioPhase === "playing" ? (
                      <>
                        <Pause className="h-4 w-4" />
                        Pause Audio
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Resume Audio
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      void handlePlayAudio(
                        latestStudentResult.message.translated_text,
                        "Tamil",
                        "student_card"
                      )
                    }
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-accent-600 px-3 py-2 text-xs font-semibold text-white hover:bg-accent-700"
                  >
                    {activeAudioTrack === "student_card" && audioPhase === "loading" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                    Play Tamil Audio
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void handlePlayAudio(
                      latestStudentResult.message.translated_text,
                      "Tamil",
                      "student_card"
                    )
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                >
                  <RotateCcw className="h-4 w-4 text-accent-600" />
                  Repeat Audio
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      latestStudentResult.message.translated_text,
                      "Tamil translation"
                    )
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                >
                  <Copy className="h-4 w-4 text-navy-700" />
                  Copy Translation
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditedStudentTamil(latestStudentResult.message.translated_text);
                    setEditingStudentCard((prev) => !prev);
                  }}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                >
                  <Edit3 className="h-4 w-4 text-amber-600" />
                  Edit Translation
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Driver -> Student */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <StatusBadge label={`Driver (Tamil) → Student (${studentLang})`} tone="success" />
              <h2 className="mt-2 text-base font-semibold text-navy-900">
                Capture Driver&apos;s Tamil Reply
              </h2>
            </div>

            <button
              type="button"
              onClick={() => handleToggleMic("driver_to_student")}
              className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                recordingFor === "driver_to_student"
                  ? "bg-rose-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-navy-800 hover:bg-slate-100"
              }`}
            >
              {recordingFor === "driver_to_student" ? (
                <>
                  <MicOff className="h-4 w-4" />
                  Stop Recording
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 text-brand-600" />
                  {speechInputAvailable ? "Driver Mic (Tamil)" : "Mic Unavailable"}
                </>
              )}
            </button>
          </div>

          <InputField
            label="Driver's Tamil message"
            placeholder="e.g., 250 ரூபாய் ஆகும் or tap Driver Mic (Tamil)"
            value={driverInput}
            onChange={(e) => setDriverInput(e.target.value)}
          />

          <div className="flex flex-wrap gap-1.5">
            {QUICK_DRIVER_TAMIL.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setDriverInput(sample)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-navy-700 hover:bg-brand-50 hover:text-brand-700"
              >
                {sample}
              </button>
            ))}
          </div>

          <PrimaryButton
            fullWidth
            variant="blue"
            className="min-h-[48px] text-base"
            loading={translatingDir === "driver_to_student"}
            onClick={() => handleTranslate("driver_to_student")}
            leftIcon={<Send className="h-4 w-4" />}
          >
            Reverse Translate to {studentLang}
          </PrimaryButton>

          {latestDriverResult && (
            <div className="space-y-3 rounded-2xl border-2 border-navy-900/15 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge
                  label={
                    latestDriverResult.message.translation_mode === "gemini_live"
                      ? "Gemini Reverse Translation"
                      : "Manual / Phrasebook Mode"
                  }
                  tone={
                    latestDriverResult.message.translation_mode === "gemini_live"
                      ? "success"
                      : "warning"
                  }
                />
                <span className="text-[11px] text-slate-500">
                  Tamil → {latestDriverResult.message.target_language}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Driver Said (Tamil)
                </p>
                <p className="mt-0.5 text-sm font-medium text-navy-800">
                  {latestDriverResult.message.original_text}
                </p>
              </div>

              <div className="rounded-xl border border-brand-200 bg-white p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">
                  Translated Reply ({studentLang})
                </p>
                <p className="mt-1 text-lg font-bold leading-relaxed text-navy-900">
                  {latestDriverResult.message.translated_text}
                </p>
              </div>

              {latestDriverResult.detected_fare_amounts.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                  Detected amount from reply: ₹
                  {latestDriverResult.detected_fare_amounts.join(", ₹")} (pre-filled below for fair fare comparison)
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                {activeAudioTrack === "driver_card" &&
                (audioPhase === "playing" || audioPhase === "paused") ? (
                  <button
                    type="button"
                    onClick={handlePauseOrResume}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-accent-600 px-3 py-2 text-xs font-semibold text-white hover:bg-accent-700"
                  >
                    {audioPhase === "playing" ? (
                      <>
                        <Pause className="h-4 w-4" />
                        Pause Reply
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Resume Reply
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      void handlePlayAudio(
                        latestDriverResult.message.translated_text,
                        studentLang,
                        "driver_card"
                      )
                    }
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    <Volume2 className="h-4 w-4" />
                    Play Reply
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void handlePlayAudio(
                      latestDriverResult.message.translated_text,
                      studentLang,
                      "driver_card"
                    )
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                >
                  <RotateCcw className="h-4 w-4 text-accent-600" />
                  Repeat Audio
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      latestDriverResult.message.translated_text,
                      "Translated reply"
                    )
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                >
                  <Copy className="h-4 w-4 text-navy-700" />
                  Copy Reply
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 10 Useful Travel Phrases */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-navy-900">
              Useful Chennai Auto Travel Phrases
            </h2>
            <p className="text-xs text-slate-600">
              Tap any phrase to load it into your card or play the spoken Tamil audio directly for the driver.
            </p>
          </div>
          <StatusBadge label="10 Ready Phrases" tone="info" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {USEFUL_TRAVEL_PHRASES.map((phrase, idx) => (
            <div
              key={phrase.english}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold text-navy-900">
                  {phrase.english}
                </p>
                <p className="text-sm font-bold text-accent-800">{phrase.tamil}</p>
                <p className="text-[11px] italic text-slate-500">{phrase.phonetic}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handlePlayAudio(phrase.tamil, "Tamil", `phrase:${idx}`)
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-700"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Play Tamil
                </button>
                <button
                  type="button"
                  onClick={() => handleUsePhrase(phrase, idx)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-slate-100"
                >
                  Use Phrase
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ARRIVE & Fare Communication */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-navy-900">
              Fare Communication &amp; ARRIVE Route Estimator
            </h2>
            <p className="text-xs text-slate-600">
              Connected with ARRIVE route distances and Tamil Nadu reference auto tariff rules (no AI arithmetic).
              {arriveJourney && (
                <span className="ml-1 font-medium text-accent-700">
                  Active/recent ARRIVE trip: {arriveJourney.origin_label} &rarr;{" "}
                  {arriveJourney.destination_label} ({arriveJourney.distance_km} km).
                </span>
              )}
            </p>
          </div>
          <Link
            to={`/fare-checker?distance=${encodeURIComponent(
              fareDistance
            )}&quotedFare=${encodeURIComponent(fareQuote)}`}
            className="text-xs font-semibold text-brand-600 hover:underline"
          >
            Open Full Fare Checker &rarr;
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          <SecondaryButton
            onClick={handleAskDriverForFare}
            leftIcon={<Languages className="h-4 w-4 text-accent-600" />}
          >
            Ask Driver for Fare (Tamil)
          </SecondaryButton>
          <SecondaryButton
            onClick={handleCommunicateEstimatedFareInTamil}
            disabled={checkingFare}
            leftIcon={<Volume2 className="h-4 w-4 text-accent-600" />}
          >
            Share Estimated Fare in Tamil
          </SecondaryButton>
        </div>

        <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
          <InputField
            label="Trip Distance (km)"
            type="number"
            min="0.1"
            step="0.1"
            placeholder="e.g., 6.0"
            value={fareDistance}
            onChange={(e) => setFareDistance(e.target.value)}
          />
          <InputField
            label="Driver Quoted Amount (₹, optional)"
            type="number"
            min="0"
            placeholder="e.g., 250"
            value={fareQuote}
            onChange={(e) => setFareQuote(e.target.value)}
          />
          <PrimaryButton
            onClick={() => runFareEstimate(Boolean(fareQuote.trim()))}
            loading={checkingFare}
            leftIcon={<Calculator className="h-4 w-4" />}
          >
            Compare Quoted &amp; Estimated Fare
          </PrimaryButton>
        </div>

        {fareResult && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-navy-900">
                Reference Estimated Fare ({fareResult.distance_km} km): ₹
                {fareResult.estimated_fare}
                {fareResult.comparison &&
                  ` vs Driver Quote: ₹${fareResult.comparison.driver_quoted_fare} (Difference: ${
                    fareResult.comparison.excess_amount > 0 ? "+" : ""
                  }₹${fareResult.comparison.excess_amount})`}
              </p>
              {fareResult.comparison && (
                <StatusBadge
                  label={
                    fareResult.comparison.verdict === "fair"
                      ? "Near Reference Estimate"
                      : fareResult.comparison.verdict === "slightly_above"
                      ? "Slightly Above Estimate"
                      : "Higher Than Reference Estimate"
                  }
                  tone={
                    fareResult.comparison.verdict === "fair"
                      ? "success"
                      : fareResult.comparison.verdict === "slightly_above"
                      ? "warning"
                      : "info"
                  }
                />
              )}
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Note:</strong> Estimated fares are reference calculations from configured Tamil Nadu auto tariff rules ({fareResult.source_reference}) and may differ from actual fares due to traffic, waiting charges, detours, luggage, or local conditions. Treat differences calmly as discussion points, not automatic proof of overcharging.
              </span>
            </div>

            {fareResult.comparison && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-slate-700">{fareResult.comparison.explanation}</p>
                {fareResult.comparison.excess_amount > 20 && (
                  <Link
                    to={`/heatmap?distance=${fareResult.distance_km}&estimatedFare=${fareResult.estimated_fare}&quotedFare=${fareResult.comparison.driver_quoted_fare}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-navy-800 hover:underline"
                  >
                    <Flame className="h-3.5 w-3.5 text-amber-600" />
                    Log Unverified Report on Heatmap &rarr;
                  </Link>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Conversation History */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-brand-600" />
            <h2 className="text-base font-semibold text-navy-900">
              Conversation History ({history.length})
            </h2>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setClearDialogOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <EmptyState
            icon={Languages}
            title="No translations yet"
            description="Your student-to-driver and driver-to-student messages will be saved here for quick replay and copying."
          />
        ) : (
          <div className="space-y-2.5">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1 break-words">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      label={`${item.source_language} → ${item.target_language}`}
                      tone={
                        item.direction === "student_to_driver" ? "info" : "success"
                      }
                    />
                    <StatusBadge
                      label={
                        item.translation_mode === "gemini_live"
                          ? "Gemini AI"
                          : item.translation_mode === "manual_mode"
                          ? "Manual Mode"
                          : "Phrasebook Fallback"
                      }
                      tone={
                        item.translation_mode === "gemini_live"
                          ? "success"
                          : "warning"
                      }
                    />
                  </div>
                  <p className="text-xs text-slate-600">{item.original_text}</p>
                  <p className="text-sm font-semibold text-navy-900">
                    {item.translated_text}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() =>
                      void handlePlayAudio(
                        item.translated_text,
                        item.target_language,
                        `history:${item.id}`
                      )
                    }
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-accent-600" />
                    Repeat
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(item.translated_text, "Translation")
                    }
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmationDialog
        open={clearDialogOpen}
        title="Clear TALK conversation history?"
        description="This removes saved conversation messages from your view without resetting daily AI usage counts."
        confirmLabel="Clear History"
        destructive
        onConfirm={handleClearHistory}
        onCancel={() => setClearDialogOpen(false)}
      />
    </div>
  );
}
