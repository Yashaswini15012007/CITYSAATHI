import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/App";
import { ToastNotifications } from "@/components/ToastNotifications";
import { AppProvider } from "@/contexts/AppContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { apiClient } from "@/services/apiClient";

const MOCK_SESSION = {
  user: {
    id: 1,
    email: "aarav@student.edu.in",
    phone_number: "+919876543210",
    is_active: true,
  },
  profile: {
    id: 1,
    user_id: 1,
    full_name: "Aarav Sharma",
    college: "Anna University",
    home_state: "Bihar",
    preferred_language: "Hindi",
    target_city: "Chennai",
  },
};

const MOCK_ACTIVE_SHARE = {
  id: 9,
  journey_id: null,
  student_display_name: "Aarav",
  starting_point: "Chennai Central Railway Station",
  destination: "Anna University / Guindy Hostel",
  origin_lat: 13.0827,
  origin_lng: 80.2707,
  dest_lat: 13.0108,
  dest_lng: 80.2354,
  journey_status: "In Progress",
  share_token: "secure-token-xyz-1234567890",
  share_path: "/track/secure-token-xyz-1234567890",
  is_active: true,
  expires_at: "2026-11-27T12:45:00Z",
  latest_lat: 13.0418,
  latest_lng: 80.2341,
  latest_location_label: "Near T. Nagar",
  last_updated_at: "2026-11-27T10:45:00Z",
  stopped_at: null,
  completed_at: null,
};

function renderAtRoute(initialEntry: string) {
  return render(
    <AppProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <AppRoutes />
          </MemoryRouter>
          <ToastNotifications />
        </ToastProvider>
      </AuthProvider>
    </AppProvider>
  );
}

describe("CitySaathi Part 9 Parent Arrival Buddy", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  it("requires explicit opt-in, starts sharing, generates link, and supports stop sharing", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/tracking/status") return { data: { active_session: null } };
        if (url === "/api/journeys") return { data: [] };
        return { data: MOCK_SESSION };
      }),
      vi.spyOn(apiClient, "post").mockImplementation(async (url: string) => {
        if (url === "/api/tracking/share/start") return { data: MOCK_ACTIVE_SHARE };
        return {
          data: {
            ...MOCK_ACTIVE_SHARE,
            is_active: false,
            share_token: null,
            share_path: null,
            latest_lat: null,
            latest_lng: null,
          },
        };
      })
    );

    renderAtRoute("/parent-tracking");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Parent Arrival Buddy" })
    ).toBeInTheDocument();

    // Without opt-in checkbox
    fireEvent.click(
      screen.getByRole("button", { name: /Enable Sharing & Create Link/i })
    );
    expect(
      await screen.findByText(/Please confirm opt-in consent/i)
    ).toBeInTheDocument();

    // With opt-in checkbox
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: /Enable Sharing & Create Link/i })
    );

    expect(
      await screen.findByText(/Live Sharing Active/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/\/track\/secure-token-xyz-1234567890/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Stop Sharing/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: /^Stop Sharing$/i })
    );
    await waitFor(() => {
      expect(screen.getByText(/Sharing Inactive/i)).toBeInTheDocument();
    });
  });

  it("opens public /track/:shareToken page without authentication and displays privacy-safe details", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url.startsWith("/api/tracking/public/")) {
          return {
            data: {
              student_display_name: "Aarav",
              starting_point: "Chennai Central",
              destination: "Anna University Hostel",
              origin_lat: 13.0827,
              origin_lng: 80.2707,
              dest_lat: 13.0108,
              dest_lng: 80.2354,
              latest_lat: 13.0418,
              latest_lng: 80.2341,
              latest_location_label: "Near T. Nagar",
              journey_status: "In Progress",
              is_active: true,
              last_updated_at: "2026-11-27T10:45:00Z",
              expires_at: "2026-11-27T12:45:00Z",
            },
          };
        }
        throw new Error("Unauthorized");
      })
    );

    renderAtRoute("/track/secure-token-xyz-1234567890");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Aarav's Arrival Journey/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/Near T\. Nagar/i)).toBeInTheDocument();
  });

  it("shows explicit error on expired or invalid public tracking link", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockRejectedValue({
        message: "This parent tracking link has expired.",
        statusCode: 410,
      })
    );

    renderAtRoute("/track/expired-token");
    expect(
      await screen.findByText(/This parent tracking link has expired\./i)
    ).toBeInTheDocument();
  });
});

const MOCK_HEATMAP_OVERVIEW = {
  total_reports: 1,
  unverified_reports: 1,
  reviewed_reports: 0,
  avg_excess_amount: 105,
  available_areas: ["Chennai Central"],
  disclaimer:
    "Reports default to 'unverified' until reviewed by moderation. Single reports are self-reported and never treated as confirmed incidents.",
  hotspots: [
    {
      area: "Chennai Central",
      latitude: 13.0827,
      longitude: 80.2707,
      report_count: 1,
      unverified_count: 1,
      reviewed_count: 0,
      avg_estimated_fare: 155,
      avg_quoted_fare: 260,
      avg_excess_amount: 105,
      max_excess_amount: 105,
      intensity: 0.55,
      is_confirmed_pattern: false,
      status_label: "Unverified reports only (not confirmed)",
    },
  ],
  reports: [
    {
      id: 10,
      location_name: "Chennai Central Auto Stand",
      area: "Chennai Central",
      latitude: 13.0827,
      longitude: 80.2707,
      distance_km: 6.0,
      estimated_fare: 155,
      driver_quoted_fare: 260,
      difference_amount: 105,
      description: "Driver refused meter and quoted flat rate near Walltax Road gate.",
      evidence_note: "App fare check comparison",
      moderation_status: "unverified",
      is_verified: false,
      incident_badge: "Unverified student report · Not a confirmed incident",
      incident_date: "2026-11-27",
      created_at: "2026-11-27T10:30:00Z",
    },
  ],
};

describe("CitySaathi Part 10 Auto Overcharge Heatmap", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  it("renders anonymized heatmap hotspots, unverified badges, filters, and allows submitting a report", async () => {
    let submitted = false;
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") {
          return { data: MOCK_SESSION };
        }
        if (url === "/api/heatmap/reports") {
          if (submitted) {
            return {
              data: {
                ...MOCK_HEATMAP_OVERVIEW,
                total_reports: 2,
                unverified_reports: 2,
              },
            };
          }
          return { data: MOCK_HEATMAP_OVERVIEW };
        }
        if (url === "/api/heatmap/my-reports") {
          return { data: submitted ? MOCK_HEATMAP_OVERVIEW.reports : [] };
        }
        return { data: {} };
      })
    );

    spies.push(
      vi.spyOn(apiClient, "post").mockImplementation(async (url: string, body?: unknown) => {
        if (url === "/api/heatmap/reports") {
          submitted = true;
          const payload = body as Record<string, unknown>;
          return {
            data: {
              id: 11,
              location_name: payload.location_name,
              area: payload.area,
              latitude: payload.latitude,
              longitude: payload.longitude,
              distance_km: payload.distance_km,
              estimated_fare: payload.estimated_fare,
              driver_quoted_fare: payload.driver_quoted_fare,
              difference_amount: 120,
              description: payload.description,
              evidence_note: payload.evidence_note ?? null,
              moderation_status: "unverified",
              is_verified: false,
              incident_badge: "Unverified student report · Not a confirmed incident",
              incident_date: "2026-11-27",
              created_at: "2026-11-27T11:00:00Z",
            },
          };
        }
        return { data: {} };
      })
    );

    renderAtRoute("/heatmap");

    expect(
      await screen.findByRole("heading", { level: 1, name: /Chennai Overcharge Heatmap/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Unverified · Not Confirmed/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Chennai Central Auto Stand/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Guindy$/i }));
    fireEvent.change(screen.getByLabelText(/Driver Quote/i), { target: { value: "275" } });
    fireEvent.change(screen.getByLabelText(/Incident Description/i), {
      target: { value: "Driver demanded Rs.275 for a short 3.5km ride to campus gate." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit Overcharge Report/i }));

    await waitFor(() => {
      expect(screen.getByText(/Report #11 submitted as Unverified/i)).toBeInTheDocument();
    });
  });

  it("blocks submission client-side when quoted fare is not higher than estimated fare", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/heatmap/reports") return { data: MOCK_HEATMAP_OVERVIEW };
        if (url === "/api/heatmap/my-reports") return { data: [] };
        return { data: {} };
      })
    );

    renderAtRoute("/heatmap");
    await screen.findByRole("heading", { level: 1, name: /Chennai Overcharge Heatmap/i });

    fireEvent.click(screen.getByRole("button", { name: /^Koyambedu$/i }));
    fireEvent.change(screen.getByLabelText(/Estimated Fare/i), { target: { value: "200" } });
    fireEvent.change(screen.getByLabelText(/Driver Quote/i), { target: { value: "180" } });
    fireEvent.change(screen.getByLabelText(/Incident Description/i), {
      target: { value: "Quoted fare was below estimate in this invalid case." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit Overcharge Report/i }));

    expect(
      await screen.findByText(/Driver quoted fare must exceed estimated fare/i)
    ).toBeInTheDocument();
  });
});

describe("CitySaathi Part 11 Integration & Route Fallbacks", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  it("renders a structured 404 fallback page on unknown routes instead of a blank screen", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockRejectedValue({
        message: "Not authenticated",
        statusCode: 401,
      })
    );

    renderAtRoute("/unknown-route-123");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /We couldn't find that CitySaathi page/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Dashboard/i })).toHaveAttribute(
      "href",
      "/dashboard"
    );
  });

  it("links FareChecker overcharge results directly to Talk and Heatmap with prefilled context", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/fare/rules") return { data: [] };
        return { data: {} };
      })
    );

    spies.push(
      vi.spyOn(apiClient, "post").mockImplementation(async (url: string) => {
        if (url === "/api/fare/calculate") {
          return {
            data: {
              state: "Tamil Nadu",
              distance_km: 6.0,
              included_distance_km: 1.8,
              additional_distance_km: 4.2,
              base_fare: 50,
              additional_fare: 105,
              regular_fare: 155,
              is_night: false,
              night_multiplier: 1.5,
              night_adjustment: 0,
              raw_total: 155,
              estimated_fare: 155,
              rounding_policy_mode: "nearest_rupee",
              rounding_is_provisional: true,
              verification_status: "verified",
              provisional_fields: ["rounding_policy"],
              source_reference: "G.O. Ms. No. 366",
              effective_date: "2013-08-25",
              helpline: "1800-425-5430",
              breakdown_steps: ["₹50 + (4.2 × ₹25) = ₹155"],
              comparison: {
                driver_quoted_fare: 260,
                excess_amount: 105,
                percentage_difference: 67.74,
                verdict: "overcharged",
                explanation: "Driver quote exceeds tariff by Rs.105.",
                suggested_response: "Sir, meter fare is around Rs.155.",
              },
            },
          };
        }
        return { data: {} };
      })
    );

    renderAtRoute("/fare-checker?distance=6.0&quotedFare=260");
    await screen.findByRole("heading", { level: 1, name: /Auto & Bus Fare Checker/i });

    fireEvent.click(screen.getByRole("button", { name: /Calculate Fair Fare/i }));

    const talkLink = await screen.findByRole("link", { name: /Respond in Tamil \(TALK\)/i });
    expect(talkLink.getAttribute("href")).toContain("/talk?distance=6&quotedFare=260");

    const heatmapLink = screen.getByRole("link", { name: /Report Overcharge on Heatmap/i });
    expect(heatmapLink.getAttribute("href")).toContain(
      "/heatmap?distance=6&estimatedFare=155&quotedFare=260"
    );
  });

  it("prefills Heatmap form fields cleanly from query parameters", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/heatmap/reports") return { data: MOCK_HEATMAP_OVERVIEW };
        if (url === "/api/heatmap/my-reports") return { data: [] };
        return { data: {} };
      })
    );

    renderAtRoute("/heatmap?distance=7.2&estimatedFare=185&quotedFare=300&area=Guindy");
    await screen.findByRole("heading", { level: 1, name: /Chennai Overcharge Heatmap/i });

    expect(screen.getByLabelText(/Area \/ Neighbourhood/i)).toHaveValue("Guindy");
    expect(screen.getByLabelText(/Distance \(km\)/i)).toHaveValue(7.2);
    expect(screen.getByLabelText(/Estimated Fare/i)).toHaveValue(185);
    expect(screen.getByLabelText(/Driver Quote/i)).toHaveValue(300);
  });
});

describe("CitySaathi Real-Time MTC Bus Tracking (RIDE)", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  it("renders live buses, third-party attribution, trip predictions, and clears layers cleanly on refresh", async () => {
    let pollCount = 0;
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/transport/stops") return { data: [] };
        if (url === "/api/transport/saved-routes") return { data: [] };
        if (url === "/api/transport/live/overview") {
          pollCount += 1;
          return {
            data: {
              feed_status: "LIVE",
              status_reason: "Latest vehicle GPS update is 18s old.",
              attribution:
                "Chennai MTC / CUMTA / Chennai One source data via Reclaim Chennai (Third-party unofficial feed — not a direct official MTC API)",
              official_mtc_url: "https://mtcbus.tn.gov.in/",
              is_unofficial_third_party: true,
              gtfs_feed_version: "fixture-2026-11-27",
              feed_timestamp: "2026-11-27T06:30:00Z",
              latest_vehicle_timestamp: "2026-11-27T06:30:00Z",
              last_successful_refresh_at: "2026-11-27T06:30:10Z",
              poll_interval_seconds: 20,
              total_vehicles_received: 2,
              matched_vehicles_count: 1,
              unmatched_vehicles_count: 1,
              trip_updates_count: 1,
              active_routes: [
                {
                  route_number: "21G",
                  route_name: "ISLAND GROUND To KILAMBAKKAM BUS TERMINUS",
                  live_vehicle_count: 1,
                  with_trip_update_count: 1,
                },
              ],
              vehicles: [
                {
                  vehicle_id: "J1291",
                  vehicle_label: "J1291",
                  latitude: 13.04 + pollCount * 0.001,
                  longitude: 80.23,
                  bearing: 180,
                  position_timestamp: "2026-11-27T06:30:00Z",
                  is_matched_to_trip: true,
                  trip_id: "TRIP-21G-1",
                  route_number: "21G",
                  route_name: "ISLAND GROUND To KILAMBAKKAM BUS TERMINUS",
                  direction_id: 0,
                  direction_label: "KILAMBAKKAM BUS TERMINUS",
                  service_tier: "DELUXE",
                  prediction_status: "live_trip_update",
                  next_stops: [
                    {
                      stop_id: "S00159",
                      stop_name: "Guindy Estate",
                      latitude: 13.0086,
                      longitude: 80.2127,
                      stop_sequence: 2,
                      predicted_arrival_at: "2026-11-27T06:35:00Z",
                      delay_seconds: 120,
                    },
                  ],
                  scheduled_stops: [],
                },
              ],
              nearby_stops: [],
            },
          };
        }
        return { data: {} };
      })
    );

    const L = (await import("leaflet")).default;
    const layerGroupInstance = (L.layerGroup as unknown as { mock?: { results?: Array<{ value: { clearLayers: ReturnType<typeof vi.fn> } }> } });

    renderAtRoute("/ride");

    expect(
      await screen.findByText(/LIVE · 2 Vehicles/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Third-party unofficial feed/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Official MTC Site/i })).toHaveAttribute(
      "href",
      "https://mtcbus.tn.gov.in/"
    );
    expect(screen.getByText(/Live TripUpdate Stop Predictions:/i)).toBeInTheDocument();
    expect(screen.getByText(/#2 Guindy Estate/i)).toBeInTheDocument();

    const mockResults = layerGroupInstance.mock?.results ?? [];
    const clearBefore =
      mockResults[mockResults.length - 1]?.value.clearLayers.mock.calls.length ?? 0;

    fireEvent.click(screen.getByRole("button", { name: /Refresh Live/i }));

    await waitFor(() => {
      expect(pollCount).toBeGreaterThanOrEqual(2);
    });
    const clearAfter =
      mockResults[mockResults.length - 1]?.value.clearLayers.mock.calls.length ?? 0;
    expect(clearAfter).toBeGreaterThan(clearBefore);
  });

  it("shows honest UNAVAILABLE state and static GTFS fallback when live feed is offline", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/transport/stops") return { data: [] };
        if (url === "/api/transport/saved-routes") return { data: [] };
        if (url === "/api/transport/live/overview") {
          return {
            data: {
              feed_status: "UNAVAILABLE",
              status_reason: "Live MTC feed is currently unreachable or timed out.",
              attribution:
                "Chennai MTC / CUMTA / Chennai One source data via Reclaim Chennai",
              official_mtc_url: "https://mtcbus.tn.gov.in/",
              is_unofficial_third_party: true,
              gtfs_feed_version: "fixture-2026-11-27",
              feed_timestamp: null,
              latest_vehicle_timestamp: null,
              last_successful_refresh_at: null,
              poll_interval_seconds: 20,
              total_vehicles_received: 0,
              matched_vehicles_count: 0,
              unmatched_vehicles_count: 0,
              trip_updates_count: 0,
              active_routes: [],
              vehicles: [],
              nearby_stops: [],
            },
          };
        }
        return { data: {} };
      })
    );

    renderAtRoute("/ride");
    expect(
      await screen.findByText(/UNAVAILABLE · 0 Vehicles/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Live bus positions currently unavailable/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /ARRIVE Metro & Rail Alternatives/i })
    ).toBeInTheDocument();
  });
});

describe("CitySaathi TALK Driver & Student AI Communication", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
    vi.restoreAllMocks();
  });

  it("completes bidirectional conversation, speech playback, translation editing, and calm fare comparison", async () => {
    const audioPlayMock = vi.fn().mockResolvedValue(undefined);
    const audioPauseMock = vi.fn();
    const audioHandlers: {
      onplaying: (() => void) | null;
      onpause: (() => void) | null;
      onended: (() => void) | null;
      onerror: (() => void) | null;
    } = {
      onplaying: null,
      onpause: null,
      onended: null,
      onerror: null,
    };

    class MockAudio {
      src: string;
      ended = false;
      play = audioPlayMock;
      pause() {
        audioPauseMock();
        audioHandlers.onpause?.();
      }
      set onplaying(cb: (() => void) | null) {
        audioHandlers.onplaying = cb;
      }
      set onpause(cb: (() => void) | null) {
        audioHandlers.onpause = cb;
      }
      set onended(cb: (() => void) | null) {
        audioHandlers.onended = cb;
      }
      set onerror(cb: (() => void) | null) {
        audioHandlers.onerror = cb;
      }
      constructor(src = "") {
        this.src = src;
      }
    }
    vi.stubGlobal("Audio", MockAudio);
    const createObjectUrlMock = vi.fn().mockReturnValue("blob:http://localhost/tamil-audio-1");
    const revokeObjectUrlMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });

    const speakMock = vi.fn();
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: speakMock,
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        getVoices: () => [{ lang: "ta-IN", name: "Tamil India" }],
      },
    });
    class MockUtterance {
      text: string;
      lang = "ta-IN";
      rate = 1;
      voice: unknown = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: MockUtterance,
    });

    let usedToday = 0;
    const historyItems: Array<Record<string, unknown>> = [];

    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/journeys") return { data: [] };
        if (url === "/api/talk/status") {
          return {
            data: {
              ai_configured: true,
              ai_status: "connected",
              status_label: "AI Connected",
              model_verified: true,
              provider: "Google Gemini API",
              model: "gemini-2.5-flash",
              driver_target_language: "Tamil",
              supported_languages: [
                { language: "English", speech_locale: "en-IN", native_label: "English" },
                { language: "Telugu", speech_locale: "te-IN", native_label: "తెలుగు" },
                { language: "Hindi", speech_locale: "hi-IN", native_label: "हिन्दी" },
                { language: "Tamil", speech_locale: "ta-IN", native_label: "தமிழ்" },
              ],
              daily_limit: 100,
              daily_limit_enabled: true,
              used_today: usedToday,
              remaining_today: 100 - usedToday,
              quota_exhausted: false,
              timezone: "Asia/Kolkata",
              usage_date: "2026-11-28",
              error_detail: null,
              notice: "Gemini AI (gemini-2.5-flash) verified and connected on the server.",
              tts_available: true,
              tts_provider: "Server Neural TTS (edge-tts ta-IN-PallaviNeural + gTTS fallback)",
            },
          };
        }
        if (url === "/api/talk/history") return { data: historyItems };
        return { data: {} };
      })
    );

    spies.push(
      vi.spyOn(apiClient, "post").mockImplementation(async (url: string, body?: unknown) => {
        if (url === "/api/talk/tts") {
          const payload = body as { language?: string };
          return {
            data: new Blob(["ID3-MP3-AUDIO"], { type: "audio/mpeg" }),
            headers: {
              "x-tts-provider": "edge-tts (ta-IN-PallaviNeural)",
              "x-tts-locale": payload.language === "Tamil" ? "ta-IN" : "en-IN",
            },
          };
        }
        if (url === "/api/talk/translate") {
          const payload = body as Record<string, unknown>;
          usedToday += 1;
          const isStudent = payload.direction === "student_to_driver";
          const msg = {
            id: usedToday,
            direction: payload.direction,
            source_language: payload.source_language,
            target_language: payload.target_language,
            original_text: payload.text,
            translated_text: isStudent
              ? "அண்ணா, தயவுசெய்து Saveetha University-க்கு அழைத்துச் செல்லுங்கள். கட்டணம் எவ்வளவு ஆகும்?"
              : "It will cost 250 rupees",
            phonetic_text: isStudent
              ? "Anna, thayavuseithu Saveetha University-kku azhaithu sellungal."
              : null,
            translation_mode: "gemini_live",
            detected_fare_amount: isStudent ? null : 250,
            created_at: "2026-11-28T07:30:00Z",
          };
          historyItems.unshift(msg);
          return {
            data: {
              message: msg,
              ai_configured: true,
              ai_status: "connected",
              status_label: "AI Connected",
              ai_usage_recorded: true,
              used_today: usedToday,
              remaining_today: 100 - usedToday,
              fallback_notice: null,
              preserved_numbers: isStudent ? [] : ["250"],
              detected_fare_amounts: isStudent ? [] : [250],
              fare_check: null,
            },
          };
        }
        if (url === "/api/fare/calculate") {
          return {
            data: {
              state: "Tamil Nadu",
              distance_km: 6.0,
              included_distance_km: 1.8,
              additional_distance_km: 4.2,
              base_fare: 50,
              additional_fare: 105,
              regular_fare: 155,
              is_night: false,
              night_multiplier: 1.5,
              night_adjustment: 0,
              raw_total: 155,
              estimated_fare: 155,
              rounding_policy_mode: "nearest_rupee",
              rounding_is_provisional: true,
              verification_status: "verified",
              provisional_fields: ["rounding_policy"],
              source_reference: "G.O. Ms. No. 366",
              effective_date: "2013-08-25",
              helpline: "1800-425-5430",
              breakdown_steps: ["₹50 + (4.2 × ₹25) = ₹155"],
              comparison: {
                driver_quoted_fare: 250,
                excess_amount: 95,
                percentage_difference: 61.29,
                verdict: "overcharged",
                explanation: "Reference tariff difference of Rs.95.",
                suggested_response: "Sir, estimated meter fare is Rs.155.",
              },
            },
          };
        }
        return { data: {} };
      })
    );

    spies.push(
      vi.spyOn(apiClient, "patch").mockImplementation(async (_url: string, body?: unknown) => {
        const payload = body as { translated_text: string };
        const updated = {
          ...historyItems[historyItems.length - 1],
          translated_text: payload.translated_text,
        };
        historyItems[historyItems.length - 1] = updated;
        return { data: updated };
      })
    );

    renderAtRoute("/talk");

    expect(await screen.findByText("AI Connected")).toBeInTheDocument();
    expect(screen.getByText(/Audio Playback Ready/i)).toBeInTheDocument();
    expect(screen.getByText(/10 Ready Phrases/i)).toBeInTheDocument();
    expect(screen.getByText(/Can you give me change\?/i)).toBeInTheDocument();

    // Student sends Saveetha University prompt
    fireEvent.change(screen.getByLabelText(/Your message \(English\)/i), {
      target: { value: "Please take me to Saveetha University. How much will it cost?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Translate to Polite Chennai Tamil/i }));

    expect(
      (await screen.findAllByText(/Saveetha University-க்கு அழைத்துச் செல்லுங்கள்/i)).length
    ).toBeGreaterThan(0);

    // Explicitly press speaker button -> fetches backend audio/mpeg -> plays & shows indicator -> pause/resume
    expect(audioPlayMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Play Tamil Audio/i }));
    expect(await screen.findByText(/Playing Tamil Audio \(ta-IN\)/i)).toBeInTheDocument();
    expect(createObjectUrlMock).toHaveBeenCalled();
    expect(audioPlayMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Pause Audio/i }));
    expect(await screen.findByText(/Audio Paused \(ta-IN\)/i)).toBeInTheDocument();
    expect(audioPauseMock).toHaveBeenCalledTimes(1);

    // Cleanly simulate track completion -> revokes blob URL
    audioHandlers.onended?.();
    expect(revokeObjectUrlMock).toHaveBeenCalledWith("blob:http://localhost/tamil-audio-1");
    vi.unstubAllGlobals();

    // Edit translation inline & save
    fireEvent.click(screen.getByRole("button", { name: /Edit Translation/i }));
    fireEvent.change(screen.getByLabelText(/Edit Tamil translation/i), {
      target: { value: "அண்ணா, Saveetha University கேட் வரைக்கும் போலாம். எவ்வளவு ஆகும்?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Translation/i }));
    await waitFor(() => {
      expect(screen.queryByLabelText(/Edit Tamil translation/i)).not.toBeInTheDocument();
      expect(
        screen.getAllByText(/Saveetha University கேட் வரைக்கும் போலாம்/i).length
      ).toBeGreaterThan(0);
    });

    // Driver Tamil reply -> Reverse translation -> Fare comparison without automatic accusation
    fireEvent.change(screen.getByLabelText(/Driver's Tamil message/i), {
      target: { value: "250 ரூபாய் ஆகும்" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Reverse Translate to English/i }));
    expect((await screen.findAllByText("It will cost 250 rupees")).length).toBeGreaterThan(0);

    fireEvent.click(
      screen.getByRole("button", { name: /Compare Quoted & Estimated Fare/i })
    );
    expect(
      await screen.findByText(/may differ from actual fares due to traffic/i)
    ).toBeInTheDocument();
  });

  it("shows honest AI Temporarily Unavailable and Speech/Audio Unavailable statuses with usable Manual Mode", async () => {
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      configurable: true,
      value: undefined,
    });

    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/journeys") return { data: [] };
        if (url === "/api/talk/status") {
          return {
            data: {
              ai_configured: false,
              ai_status: "temporarily_unavailable",
              status_label: "AI Temporarily Unavailable",
              model_verified: false,
              provider: "Google Gemini API",
              model: "gemini-2.5-flash",
              driver_target_language: "Tamil",
              supported_languages: [
                { language: "English", speech_locale: "en-IN", native_label: "English" },
                { language: "Tamil", speech_locale: "ta-IN", native_label: "தமிழ்" },
              ],
              daily_limit: 100,
              daily_limit_enabled: true,
              used_today: 0,
              remaining_today: 100,
              quota_exhausted: true,
              timezone: "Asia/Kolkata",
              usage_date: "2026-11-28",
              error_detail: "Gemini API quota exhausted.",
              notice: "Gemini API quota exhausted.",
              tts_available: false,
            },
          };
        }
        if (url === "/api/talk/history") return { data: [] };
        return { data: {} };
      })
    );

    renderAtRoute("/talk");

    expect(await screen.findByText("AI Temporarily Unavailable")).toBeInTheDocument();
    expect(screen.getByText("Speech Recognition Unavailable")).toBeInTheDocument();
    expect(screen.getByText("Audio Playback Unavailable")).toBeInTheDocument();
    expect(
      screen.getByText(/Manual Translation Mode and curated Chennai Tamil phrases remain fully usable/i)
    ).toBeInTheDocument();
  });

  it("reports explicit missing Tamil voice error instead of silently pretending audio played", async () => {
    const englishOnlyVoices = [{ lang: "en-US", name: "Microsoft David Desktop" }];
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: vi.fn(),
        cancel: vi.fn(),
        getVoices: () => englishOnlyVoices,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
    class MockUtterance {
      text: string;
      lang = "";
      rate = 1;
      voice: unknown = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: MockUtterance,
    });

    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/journeys") return { data: [] };
        if (url === "/api/talk/status") {
          return {
            data: {
              ai_configured: false,
              ai_status: "manual_mode",
              status_label: "Manual Translation Mode",
              model_verified: false,
              provider: "Google Gemini API",
              model: "gemini-2.5-flash",
              driver_target_language: "Tamil",
              supported_languages: [],
              daily_limit: 100,
              daily_limit_enabled: true,
              used_today: 0,
              remaining_today: 100,
              quota_exhausted: false,
              timezone: "Asia/Kolkata",
              usage_date: "2026-11-30",
              error_detail: null,
              notice: "Manual mode",
              tts_available: true,
            },
          };
        }
        if (url === "/api/talk/history") return { data: [] };
        return { data: {} };
      })
    );

    spies.push(
      vi.spyOn(apiClient, "post").mockRejectedValue(new Error("Server TTS unreachable"))
    );

    renderAtRoute("/talk");
    expect(await screen.findByText(/10 Ready Phrases/i)).toBeInTheDocument();

    const playButtons = screen.getAllByRole("button", { name: /^Play Tamil$/i });
    fireEvent.click(playButtons[4]); // "I am going to Chennai Central."

    expect(
      (await screen.findAllByText(/Tamil \(ta-IN\) voice is not installed on this browser or OS/i)).length
    ).toBeGreaterThan(0);
  });
});

describe("CitySaathi ARRIVE Origin-to-Destination Route Planning", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
    sessionStorage.clear();
  });

  it("supports origin/destination search, swap, distinct alternatives, zoom-to-route, and persists route across refresh", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string, config?: unknown) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/locations") return { data: [] };
        if (url === "/api/journeys") return { data: [] };
        if (url.startsWith("/api/journeys/places")) {
          const query = ((config as { params?: { q?: string } })?.params?.q || "").toLowerCase();
          if (query.includes("saveetha")) {
            return {
              data: [
                {
                  label: "Saveetha University (Thiruverkadu / Velappanchavadi Campus)",
                  lat: 13.0574,
                  lng: 80.1232,
                  source: "Chennai Transit Catalog",
                  category: "College",
                },
              ],
            };
          }
          return {
            data: [
              {
                label: "Chennai Central Railway Station",
                lat: 13.0827,
                lng: 80.2707,
                source: "Chennai Transit Catalog",
                category: "Railway station",
              },
            ],
          };
        }
        return { data: {} };
      })
    );

    spies.push(
      vi.spyOn(apiClient, "post").mockImplementation(async (url: string) => {
        if (url === "/api/journeys/plan") {
          return {
            data: {
              origin: {
                label: "Chennai Central Railway Station",
                lat: 13.0827,
                lng: 80.2707,
                source: "Selected coordinates",
              },
              destination: {
                label: "Saveetha University (Thiruverkadu / Velappanchavadi Campus)",
                lat: 13.0574,
                lng: 80.1232,
                source: "Selected coordinates",
              },
              distance_km: 19.4,
              duration_minutes: 34.2,
              route_source: "OSRM (OpenStreetMap)",
              polyline: [
                [13.0827, 80.2707],
                [13.071, 80.195],
                [13.0574, 80.1232],
              ],
              alternatives: [
                {
                  option_id: "auto-0",
                  mode: "auto",
                  label: "Auto / Road — Fastest Route",
                  information_type: "estimated",
                  badge_label: "Fastest Route (OSRM)",
                  data_freshness: "estimated_road_geometry",
                  distance_km: 19.4,
                  duration_minutes: 34.2,
                  confirmed_details: null,
                  notes: "Road distance estimated by OSRM.",
                  polyline: [
                    [13.0827, 80.2707],
                    [13.071, 80.195],
                    [13.0574, 80.1232],
                  ],
                  intermediate_stops: [],
                  steps: [
                    {
                      instruction: "Start on EVR Periyar Salai",
                      road_name: "EVR Periyar Salai",
                      distance_km: 5.2,
                      duration_minutes: 9.0,
                    },
                  ],
                },
                {
                  option_id: "auto-1",
                  mode: "auto",
                  label: "Auto / Road — Alternative Route 1",
                  information_type: "estimated",
                  badge_label: "Alternative Route 1 (OSRM)",
                  data_freshness: "estimated_road_geometry",
                  distance_km: 20.8,
                  duration_minutes: 38.5,
                  confirmed_details: null,
                  notes: "Secondary arterial route.",
                  polyline: [
                    [13.0827, 80.2707],
                    [13.05, 80.2],
                    [13.0574, 80.1232],
                  ],
                  intermediate_stops: [],
                  steps: [],
                },
                {
                  option_id: "bus-gtfs",
                  mode: "bus",
                  label: "MTC Bus (54E)",
                  information_type: "partial_confirmed",
                  badge_label: "Static GTFS Schedule · Live Track in RIDE",
                  data_freshness: "scheduled_static_only",
                  distance_km: 18.6,
                  duration_minutes: null,
                  confirmed_details: "Board M.G.R. Central → Saveetha Hospital",
                  notes: "Static GTFS schedule stops shown on map.",
                  polyline: [
                    [13.0815, 80.2725],
                    [13.0533, 80.1237],
                  ],
                  intermediate_stops: [
                    { label: "M.G.R. Central", lat: 13.0815, lng: 80.2725, kind: "bus_stop" },
                    { label: "Saveetha Hospital", lat: 13.0533, lng: 80.1237, kind: "bus_stop" },
                  ],
                  steps: [],
                },
              ],
            },
          };
        }
        return { data: {} };
      })
    );

    const view = renderAtRoute("/arrive");
    await screen.findByRole("heading", { level: 1, name: /Smart Arrival Journey Planner/i });

    // Search destination for Saveetha
    fireEvent.change(
      screen.getByPlaceholderText(/e.g., Saveetha University, Airport, Tambaram/i),
      { target: { value: "Saveetha" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /Search Destination/i }));
    fireEvent.click(
      await screen.findByText(/Saveetha University \(Thiruverkadu \/ Velappanchavadi Campus\)/i)
    );

    // Swap and swap back
    fireEvent.click(screen.getByRole("button", { name: /Swap Origin & Destination/i }));
    expect(screen.getByPlaceholderText(/Search station, bus stop, or use GPS/i)).toHaveValue(
      "Saveetha University (Thiruverkadu / Velappanchavadi Campus)"
    );
    fireEvent.click(screen.getByRole("button", { name: /Swap Origin & Destination/i }));

    // Plan route
    fireEvent.click(screen.getByRole("button", { name: /Find Arrival Route/i }));
    expect((await screen.findAllByText(/19\.4 km · Est\. 34\.2 min/i)).length).toBeGreaterThan(0);
    expect(screen.getByText(/Start on EVR Periyar Salai/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Zoom to Route/i })).toBeInTheDocument();

    // Switch to distinct Alternative Route 1 -> updates distance readout cleanly
    fireEvent.click(screen.getByText(/Auto \/ Road — Alternative Route 1/i));
    expect((await screen.findAllByText(/20\.8 km · Est\. 38\.5 min/i)).length).toBeGreaterThan(0);

    // Switch to GTFS Bus -> shows verified stops cleanly
    fireEvent.click(screen.getByText(/MTC Bus \(54E\)/i));
    expect((await screen.findAllByText(/M\.G\.R\. Central → Saveetha Hospital/i)).length).toBeGreaterThan(0);

    // Simulated page refresh preserves planned route from sessionStorage
    view.unmount();
    renderAtRoute("/arrive");
    expect((await screen.findAllByText(/M\.G\.R\. Central → Saveetha Hospital/i)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Zoom to Route/i })).toBeInTheDocument();
  });

  it("shows honest error state and retry option when routing provider fails", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/auth/me") return { data: MOCK_SESSION };
        if (url === "/api/locations") return { data: [] };
        if (url === "/api/journeys") return { data: [] };
        return { data: {} };
      })
    );
    spies.push(
      vi.spyOn(apiClient, "post").mockRejectedValue({
        message: "Routing provider timed out while calculating the path.",
        statusCode: 503,
      })
    );

    renderAtRoute("/arrive");
    await screen.findByRole("heading", { level: 1, name: /Smart Arrival Journey Planner/i });

    fireEvent.change(
      screen.getByPlaceholderText(/e.g., Saveetha University, Airport, Tambaram/i),
      { target: { value: "Tambaram Railway Station" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /Find Arrival Route/i }));

    expect(
      await screen.findByText(/Routing provider timed out while calculating the path/i)
    ).toBeInTheDocument();
  });
});

describe("CitySaathi Competition-Ready Student Travel Companion", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  it("renders dashboard welcome section, real DB travel stats, all feature Explore links, and 11 sidebar routes", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/health") {
          return { data: { status: "healthy" } };
        }
        if (url === "/api/dashboard") {
          return {
            data: {
              student: {
                full_name: "Aarav Sharma",
                email: "aarav@student.edu.in",
                phone_number: "+919876543210",
                college: "Anna University",
                home_state: "Bihar",
                preferred_language: "Hindi",
                target_city: "Chennai",
              },
              welcome_message: "Welcome to Chennai, Aarav!",
              saved_locations_count: 4,
              saved_locations: [
                {
                  id: 1,
                  user_id: 1,
                  name: "Anna University Hostel",
                  category: "Hostel",
                  address: "Guindy, Chennai",
                  latitude: 13.0108,
                  longitude: 80.2354,
                  notes: null,
                  created_at: "2026-12-01T10:00:00Z",
                  updated_at: "2026-12-01T10:00:00Z",
                },
              ],
              recent_journeys: [],
              first_week: {
                total_tasks: 5,
                completed_tasks: 2,
                completion_percent: 40,
                tasks: [],
              },
              parent_sharing: {
                is_active: true,
                guardian_name: "Meera Sharma",
                last_checkpoint: "Near T. Nagar",
                share_token: "live-token-123",
                destination: "Anna University",
              },
              travel_stats: {
                total_trips: 7,
                completed_trips: 5,
                active_journeys: 1,
                total_distance_km: 48.5,
                talk_translations_count: 12,
                overcharge_reports_count: 2,
                community_reports_count: 19,
              },
            },
          };
        }
        return { data: MOCK_SESSION };
      })
    );

    renderAtRoute("/dashboard");

    expect(await screen.findByText(/Welcome to Chennai, Aarav!/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Aarav Sharma/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Trips Logged/i)).toBeInTheDocument();
    expect(screen.getByText(/Distance Planned/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Saved Places/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Driver Translations/i)).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Explore ARRIVE/i })).toHaveAttribute("href", "/arrive");
    expect(screen.getByRole("link", { name: /Explore RIDE/i })).toHaveAttribute("href", "/ride");
    expect(screen.getByRole("link", { name: /Explore TALK/i })).toHaveAttribute("href", "/talk");
    expect(screen.getByRole("link", { name: /Explore Fare Checker/i })).toHaveAttribute(
      "href",
      "/fare-checker"
    );
    expect(screen.getByRole("link", { name: /Explore Overcharge Map/i })).toHaveAttribute(
      "href",
      "/heatmap"
    );

    const sidebar = screen.getByRole("complementary");
    const expectedSidebarRoutes = [
      "/dashboard",
      "/arrive",
      "/ride",
      "/fare-checker",
      "/talk",
      "/parent-tracking",
      "/heatmap",
      "/saved-places",
      "/trip-history",
      "/profile",
      "/settings",
    ];
    for (const route of expectedSidebarRoutes) {
      const link = within(sidebar)
        .getAllByRole("link")
        .find((el) => el.getAttribute("href") === route);
      expect(link).toBeTruthy();
    }
  });

  it("shows API Offline · Retry when /api/health fails and API Online only when healthy", async () => {
    let healthy = false;
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/health") {
          if (!healthy) {
            throw new Error("Backend unreachable");
          }
          return { data: { status: "healthy" } };
        }
        if (url === "/api/dashboard") {
          return {
            data: {
              student: {
                full_name: "Aarav Sharma",
                email: "aarav@student.edu.in",
                phone_number: "+919876543210",
                college: "Anna University",
                home_state: "Bihar",
                preferred_language: "Hindi",
                target_city: "Chennai",
              },
              welcome_message: "Welcome to Chennai, Aarav!",
              saved_locations_count: 0,
              saved_locations: [],
              recent_journeys: [],
              first_week: {
                total_tasks: 5,
                completed_tasks: 0,
                completion_percent: 0,
                tasks: [],
              },
              parent_sharing: {
                is_active: false,
                guardian_name: null,
                last_checkpoint: null,
                share_token: null,
                destination: null,
              },
              travel_stats: {
                total_trips: 0,
                completed_trips: 0,
                active_journeys: 0,
                total_distance_km: 0,
                talk_translations_count: 0,
                overcharge_reports_count: 0,
                community_reports_count: 0,
              },
            },
          };
        }
        return { data: MOCK_SESSION };
      })
    );

    renderAtRoute("/dashboard");

    const retryBtn = await screen.findByRole("button", { name: /API Offline · Retry/i });
    expect(retryBtn).toBeInTheDocument();
    expect(screen.queryByText(/API Online/i)).not.toBeInTheDocument();

    healthy = true;
    fireEvent.click(retryBtn);

    expect(await screen.findByText(/API Online/i)).toBeInTheDocument();
  });

  it("shows consent guarantees and 24x7 emergency assistance on Parent Arrival Buddy", async () => {
    spies.push(
      vi.spyOn(apiClient, "get").mockImplementation(async (url: string) => {
        if (url === "/api/health") return { data: { status: "healthy" } };
        if (url === "/api/tracking/status") return { data: { active_session: MOCK_ACTIVE_SHARE } };
        if (url === "/api/journeys") return { data: [] };
        return { data: MOCK_SESSION };
      })
    );

    renderAtRoute("/parent-tracking");

    expect(await screen.findByText(/Consent & Privacy Guarantees/i)).toBeInTheDocument();
    expect(screen.getByText(/24×7 Emergency Assistance/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /112/i })).toHaveAttribute("href", "tel:112");
    expect(screen.getByRole("link", { name: /1800 425 5430/i })).toHaveAttribute(
      "href",
      "tel:18004255430"
    );
    expect(screen.getByRole("link", { name: /108/i })).toHaveAttribute("href", "tel:108");
    expect(screen.getByRole("link", { name: /139/i })).toHaveAttribute("href", "tel:139");
    expect(
      screen.getByRole("button", { name: /Copy Safety Alert & GPS Summary/i })
    ).toBeInTheDocument();
  });
});
