import { useCallback, useEffect, useState } from "react";
import { fetchHealthStatus } from "@/services/healthService";
import type { ApiError, HealthResponse } from "@/types/api";

interface HealthState {
  data: HealthResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useHealthCheck(): HealthState {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const checkHealth = useCallback((showLoading = false) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setData(null);
      setLoading(false);
      setError("No network connection");
      return;
    }
    if (showLoading) {
      setLoading(true);
    }

    fetchHealthStatus()
      .then((resp) => {
        if (resp?.status === "healthy") {
          setData(resp);
          setLoading(false);
          setError(null);
        } else {
          setData(null);
          setLoading(false);
          setError("Backend returned degraded health status");
        }
      })
      .catch((err: ApiError) => {
        setData(null);
        setLoading(false);
        setError(err?.message || "Backend unreachable");
      });
  }, []);

  useEffect(() => {
    checkHealth(true);

    const onOnlineOrFocus = () => checkHealth(false);
    const onOffline = () => {
      setData(null);
      setLoading(false);
      setError("Network offline");
    };

    window.addEventListener("focus", onOnlineOrFocus);
    window.addEventListener("online", onOnlineOrFocus);
    window.addEventListener("offline", onOffline);
    const intervalId = window.setInterval(() => checkHealth(false), 30000);

    return () => {
      window.removeEventListener("focus", onOnlineOrFocus);
      window.removeEventListener("online", onOnlineOrFocus);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(intervalId);
    };
  }, [checkHealth]);

  return {
    data,
    loading,
    error,
    refresh: () => checkHealth(true),
  };
}
