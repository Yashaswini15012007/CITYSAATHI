import { useEffect, useState, type FormEvent } from "react";
import {
  Calculator,
  Copy,
  Flame,
  Info,
  Languages,
  Moon,
  ShieldAlert,
  Sun,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/hooks/useToast";
import { calculateAutoFare, fetchFareRules } from "@/services/fareService";
import type {
  ApiError,
  FareCalculationResponse,
  FareRule,
} from "@/types/api";

function getLocalDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getLocalTimeString(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
}

function isTimeInNightWindow(timeStr: string, start: string, end: string): boolean {
  if (!timeStr.includes(":")) return false;
  if (start <= end) {
    return timeStr >= start && timeStr < end;
  }
  return timeStr >= start || timeStr < end;
}

export function FareCheckerPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [rules, setRules] = useState<FareRule[]>([]);
  const [selectedState, setSelectedState] = useState("Tamil Nadu");
  const [distanceKm, setDistanceKm] = useState(
    searchParams.get("distance") || "6.0"
  );
  const [journeyDate, setJourneyDate] = useState(getLocalDateString);
  const [journeyTime, setJourneyTime] = useState(
    searchParams.get("time") || "14:00"
  );
  const [quotedFare, setQuotedFare] = useState(
    searchParams.get("quotedFare") || "250"
  );

  const [result, setResult] = useState<FareCalculationResponse | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchFareRules()
      .then((list) => {
        setRules(list);
        if (list.length > 0 && !list.some((r) => r.state === "Tamil Nadu")) {
          setSelectedState(list[0].state);
        }
      })
      .catch(() => {
        // Non-fatal; calculate endpoint still validates state
      });
  }, []);

  const activeRule = rules.find((r) => r.state === selectedState);
  const nightStart = activeRule?.night_window.start || "22:00";
  const nightEnd = activeRule?.night_window.end || "05:00";
  const isNightPreview = isTimeInNightWindow(journeyTime, nightStart, nightEnd);

  const runCalculation = async (
    distVal: string,
    dateVal: string,
    timeVal: string,
    quoteVal: string,
    stateVal: string
  ) => {
    setError(null);
    if (!dateVal.trim() || !timeVal.trim()) {
      setError("Please select both a valid journey date and local time.");
      return;
    }
    const dist = Number(distVal);
    if (!distVal.trim() || Number.isNaN(dist) || dist <= 0 || dist > 500) {
      setError("Enter a valid trip distance between 0.1 and 500 km.");
      return;
    }

    let parsedQuote: number | null = null;
    if (quoteVal.trim()) {
      parsedQuote = Number(quoteVal);
      if (Number.isNaN(parsedQuote) || parsedQuote < 0 || parsedQuote > 50000) {
        setError("Enter a valid non-negative driver quote (up to ₹50,000).");
        return;
      }
    }

    setCalculating(true);
    try {
      const calc = await calculateAutoFare({
        distance_km: dist,
        journey_date: dateVal,
        journey_time: timeVal,
        driver_quoted_fare: parsedQuote,
        state: stateVal,
      });
      setResult(calc);
    } catch (err) {
      setResult(null);
      setError((err as ApiError).message || "Unable to calculate fare.");
    } finally {
      setCalculating(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await runCalculation(
      distanceKm,
      journeyDate,
      journeyTime,
      quotedFare,
      selectedState
    );
  };

  const handleLoadPptExample = async () => {
    setSelectedState("Tamil Nadu");
    setDistanceKm("6.0");
    setJourneyTime("14:00");
    setQuotedFare("250");
    await runCalculation("6.0", journeyDate, "14:00", "250", "Tamil Nadu");
  };

  const handleCopyResponse = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast({
        tone: "success",
        title: "Suggested response copied",
      });
    } catch {
      showToast({
        tone: "info",
        title: "Copy manually",
        message: text,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label="Fare Engine · Transparent Auto Tariffs" tone="info" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Auto &amp; Bus Fare Checker
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Verify driver quotes against state-configured tariffs using exact arithmetic.
          </p>
        </div>

        <SecondaryButton onClick={handleLoadPptExample}>
          Load PPT Example (6.0 km · ₹250)
        </SecondaryButton>
      </div>

      {activeRule && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-soft">
          <div className="flex items-start gap-2 text-slate-700">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
            <span>
              <strong>{activeRule.state}:</strong> ₹{activeRule.base_fare} for first{" "}
              {activeRule.included_distance_km} km + ₹{activeRule.additional_fare_per_km}
              /km &middot; Night ({nightStart}–{nightEnd}): {activeRule.night_multiplier}
              &times; &middot; Source: {activeRule.source_reference} (Effective{" "}
              {activeRule.effective_date}).
            </span>
          </div>
          {activeRule.provisional_fields.length > 0 && (
            <StatusBadge
              label={`Provisional: ${activeRule.provisional_fields.join(", ")}`}
              tone="warning"
            />
          )}
        </div>
      )}

      {error && (
        <ErrorState
          title="Calculation issue"
          message={error}
          onRetry={() =>
            runCalculation(distanceKm, journeyDate, journeyTime, quotedFare, selectedState)
          }
        />
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft lg:col-span-2"
          noValidate
        >
          <div className="space-y-1.5">
            <label
              htmlFor="state-fare-rule"
              className="block text-sm font-medium text-navy-800"
            >
              State Tariff Configuration
            </label>
            <select
              id="state-fare-rule"
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
            >
              {(rules.length > 0
                ? rules
                : [{ state: "Tamil Nadu", state_slug: "tamil_nadu" }]
              ).map((r) => (
                <option key={r.state_slug} value={r.state}>
                  {r.state}
                </option>
              ))}
            </select>
          </div>

          <InputField
            label="Trip Distance (km)"
            type="number"
            min="0.1"
            step="0.1"
            placeholder="e.g., 6.0"
            value={distanceKm}
            onChange={(e) => setDistanceKm(e.target.value)}
            helperText="First 1.8 km is included in the ₹50 minimum fare."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Journey Date"
              type="date"
              value={journeyDate}
              onChange={(e) => setJourneyDate(e.target.value)}
            />
            <InputField
              label="Local Time"
              type="time"
              value={journeyTime}
              onChange={(e) => setJourneyTime(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-navy-800">
              {isNightPreview ? (
                <>
                  <Moon className="h-4 w-4 text-brand-600" />
                  Night tariff window ({nightStart}–{nightEnd})
                </>
              ) : (
                <>
                  <Sun className="h-4 w-4 text-amber-500" />
                  Daytime tariff window
                </>
              )}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setJourneyTime("14:00")}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-navy-700 hover:bg-slate-100"
              >
                Day (14:00)
              </button>
              <button
                type="button"
                onClick={() => setJourneyTime("23:00")}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-navy-700 hover:bg-slate-100"
              >
                Night (23:00)
              </button>
              <button
                type="button"
                onClick={() => setJourneyTime(getLocalTimeString())}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-accent-700 hover:bg-accent-50"
              >
                Now
              </button>
            </div>
          </div>

          <InputField
            label="Driver Quoted Fare (₹) — optional"
            type="number"
            min="0"
            step="1"
            placeholder="e.g., 250"
            value={quotedFare}
            onChange={(e) => setQuotedFare(e.target.value)}
            helperText="Enter the amount quoted by the driver to check for overcharging."
          />

          <PrimaryButton
            type="submit"
            fullWidth
            loading={calculating}
            leftIcon={<Calculator className="h-4 w-4" />}
          >
            Calculate Fair Fare
          </PrimaryButton>
        </form>

        <div className="space-y-4 lg:col-span-3">
          {!result ? (
            <EmptyState
              icon={Calculator}
              title="Ready to check your auto fare"
              description="Enter trip distance, local time, and optional driver quote — or click Load PPT Example to inspect ₹50 + (₹25 × 4.2) = ₹155."
            />
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Applicable Estimated Fare
                    </p>
                    <p className="mt-1 text-3xl font-bold text-navy-900">
                      ₹{result.estimated_fare}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {result.distance_km} km total ({result.included_distance_km} km
                      base + {result.additional_distance_km} km extra)
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <StatusBadge
                      label={
                        result.is_night
                          ? `Night ${result.night_multiplier}×`
                          : "Daytime Tariff"
                      }
                      tone={result.is_night ? "info" : "success"}
                    />
                    {result.rounding_is_provisional && (
                      <StatusBadge
                        label={`Rounding: ${result.rounding_policy_mode} (Provisional)`}
                        tone="warning"
                      />
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Fare Breakdown
                  </p>
                  <ul className="space-y-1.5 text-xs text-navy-800">
                    {result.breakdown_steps.map((step) => (
                      <li
                        key={step}
                        className="rounded-lg bg-slate-50 px-3 py-2 font-medium"
                      >
                        {step}
                      </li>
                    ))}
                  </ul>
                  <p className="pt-1 text-[11px] text-slate-500">
                    Source: {result.source_reference} &middot; Effective{" "}
                    {result.effective_date}
                  </p>
                  <p className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px] text-amber-900">
                    Estimate Notice: This amount is an estimate excluding waiting time
                    (₹1/min under G.O. Ms. No. 366), luggage, or ghat road surcharges.
                    Actual metered fare may vary depending on traffic delays and
                    applicable rules.
                  </p>
                </div>
              </div>

              {result.comparison && (
                <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-navy-900">
                      Driver Quote Comparison
                    </h2>
                    <StatusBadge
                      label={
                        result.comparison.verdict === "fair"
                          ? "Fair Quote"
                          : result.comparison.verdict === "slightly_above"
                          ? "Slightly Above Estimate"
                          : "Overcharge Detected"
                      }
                      tone={
                        result.comparison.verdict === "fair"
                          ? "success"
                          : result.comparison.verdict === "slightly_above"
                          ? "warning"
                          : "error"
                      }
                      withDot
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Estimated Fare</p>
                      <p className="mt-0.5 text-base font-bold text-navy-900">
                        ₹{result.estimated_fare}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Driver Quote</p>
                      <p className="mt-0.5 text-base font-bold text-navy-900">
                        ₹{result.comparison.driver_quoted_fare}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Difference</p>
                      <p
                        className={`mt-0.5 text-base font-bold ${
                          result.comparison.excess_amount > 0
                            ? "text-rose-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {result.comparison.excess_amount > 0 ? "+" : ""}₹
                        {result.comparison.excess_amount} (
                        {result.comparison.percentage_difference > 0 ? "+" : ""}
                        {result.comparison.percentage_difference}%)
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700">
                    {result.comparison.explanation}
                  </p>

                  <div className="rounded-xl border border-accent-200 bg-accent-50/50 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-accent-800">
                        Polite Suggested Response
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyResponse(result.comparison!.suggested_response)
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-accent-700 shadow-soft hover:bg-slate-50"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </button>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-navy-900">
                      &ldquo;{result.comparison.suggested_response}&rdquo;
                    </p>
                    {result.helpline && result.comparison.verdict === "overcharged" && (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-rose-700">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        TN Transport Overcharge Helpline: {result.helpline}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        to={`/talk?distance=${result.distance_km}&quotedFare=${result.comparison.driver_quoted_fare}&draft=${encodeURIComponent(result.comparison.suggested_response)}`}
                      >
                        <SecondaryButton
                          className="min-h-[36px] px-3 py-1.5 text-xs"
                          leftIcon={<Languages className="h-3.5 w-3.5 text-accent-600" />}
                        >
                          Respond in Tamil (TALK)
                        </SecondaryButton>
                      </Link>
                      {result.comparison.verdict !== "fair" && (
                        <Link
                          to={`/heatmap?distance=${result.distance_km}&estimatedFare=${result.estimated_fare}&quotedFare=${result.comparison.driver_quoted_fare}`}
                        >
                          <SecondaryButton
                            className="min-h-[36px] px-3 py-1.5 text-xs"
                            leftIcon={<Flame className="h-3.5 w-3.5 text-rose-600" />}
                          >
                            Report Overcharge on Heatmap
                          </SecondaryButton>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
