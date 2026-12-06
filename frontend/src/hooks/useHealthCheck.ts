import { useEffect, useState } from "react";
import { fetchHealthStatus } from "@/services/healthService";
import type { ApiError, HealthResponse } from "@/types/api";

interface HealthState {
  data: HealthResponse | null;
  loading: boolean;
  error: string | null;
}

export function useHealthCheck(): HealthState {
  const [state, setState] = useState<HealthState>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;

    fetchHealthStatus()
      .then((data) => {
        if (active) {
          setState({ data, loading: false, error: null });
        }
      })
      .catch((err: ApiError) => {
        if (active) {
          setState({
            data: null,
            loading: false,
            error: err.message || "Backend unreachable",
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return state;
}
