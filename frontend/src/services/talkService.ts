import { apiClient } from "@/services/apiClient";
import type {
  MessageResponse,
  TalkLanguage,
  TalkMessageRecord,
  TalkStatusResponse,
  TalkTranslatePayload,
  TalkTranslateResponse,
} from "@/types/api";

export async function fetchTalkStatus(forceVerify = false): Promise<TalkStatusResponse> {
  const { data } = await apiClient.get<TalkStatusResponse>("/api/talk/status", {
    params: forceVerify ? { force_verify: true } : undefined,
  });
  return data;
}

export async function translateTalkMessage(
  payload: TalkTranslatePayload
): Promise<TalkTranslateResponse> {
  const { data } = await apiClient.post<TalkTranslateResponse>(
    "/api/talk/translate",
    payload
  );
  return data;
}

export interface TalkTtsAudioResponse {
  blob: Blob;
  provider: string;
  locale: string;
}

export async function fetchTalkTtsAudio(
  text: string,
  language: TalkLanguage,
  signal?: AbortSignal
): Promise<TalkTtsAudioResponse> {
  const res = await apiClient.post<Blob>(
    "/api/talk/tts",
    { text, language },
    { responseType: "blob", signal }
  );
  const blob = res.data;
  if (!(blob instanceof Blob) || blob.size === 0) {
    throw new Error("Server returned empty audio data.");
  }
  const mime = (blob.type || "").toLowerCase();
  if (mime && !mime.startsWith("audio/") && !mime.includes("octet-stream")) {
    throw new Error(`Unsupported audio MIME type received: ${blob.type}`);
  }
  const headers = res.headers as Record<string, string | undefined>;
  return {
    blob: mime ? blob : new Blob([blob], { type: "audio/mpeg" }),
    provider: headers["x-tts-provider"] || "Server Neural TTS",
    locale: headers["x-tts-locale"] || (language === "Tamil" ? "ta-IN" : "en-IN"),
  };
}

export async function editTalkMessage(
  messageId: number,
  translatedText: string
): Promise<TalkMessageRecord> {
  const { data } = await apiClient.patch<TalkMessageRecord>(
    `/api/talk/history/${messageId}`,
    { translated_text: translatedText }
  );
  return data;
}

export async function fetchTalkHistory(): Promise<TalkMessageRecord[]> {
  const { data } = await apiClient.get<TalkMessageRecord[]>("/api/talk/history");
  return data;
}

export async function clearTalkHistory(): Promise<MessageResponse> {
  const { data } = await apiClient.delete<MessageResponse>("/api/talk/history");
  return data;
}
