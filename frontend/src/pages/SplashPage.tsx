import { ArrowRight, Bus, Compass, MessageSquare, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandLogo, BrandMark } from "@/components/BrandLogo";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";

const HIGHLIGHTS = [
  {
    icon: Compass,
    title: "ARRIVE",
    detail: "Step-by-step arrival guidance from Chennai hubs to campus.",
  },
  {
    icon: Bus,
    title: "RIDE",
    detail: "MTC bus finder paired with transparent auto fare estimates.",
  },
  {
    icon: MessageSquare,
    title: "TALK",
    detail: "Local driver communication support across language barriers.",
  },
];

export function SplashPage() {
  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 text-navy-800">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <BrandLogo subtitle="Student Travel Companion" />
          <div className="flex items-center gap-2">
            <Link to="/login">
              <SecondaryButton className="min-h-[38px] px-3 py-1.5 text-xs">
                Sign In
              </SecondaryButton>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-10">
          <div className="flex flex-wrap items-center gap-3">
            <BrandMark size="xl" />
            <div className="space-y-1">
              <StatusBadge label="Chennai Student Edition · Innovate India 2026" tone="warning" withDot />
              <p className="text-xs font-semibold tracking-wide text-accent-600">
                Trusted Navigation · Fair Fares · Safe Parent Sharing
              </p>
            </div>
          </div>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
            Your city may be new, but travelling shouldn&apos;t be difficult.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Built for first-year and out-of-state students arriving in Chennai. Plan safe
            routes from railway stations and terminals, verify fair auto and bus fares,
            and communicate clearly with local drivers.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/dashboard" className="sm:w-auto">
              <PrimaryButton
                fullWidth
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Open Student Dashboard
              </PrimaryButton>
            </Link>
            <Link to="/register" className="sm:w-auto">
              <SecondaryButton fullWidth>Create Student Account</SecondaryButton>
            </Link>
          </div>

          <div className="mt-8 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3">
            {HIGHLIGHTS.map(({ icon: Icon, title, detail }) => (
              <div
                key={title}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-50 text-accent-700">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="mt-3 text-sm font-semibold text-navy-900">{title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-accent-600" />
            <span>
              Includes Parent Arrival Buddy, Overcharge Heatmap, and First-Week Guide.
            </span>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        CitySaathi &middot; Student Travel Companion
      </footer>
    </div>
  );
}
