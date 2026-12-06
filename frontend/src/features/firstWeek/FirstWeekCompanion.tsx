import { useState } from "react";
import { ArrowUpRight, CheckCircle2, Circle, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusBadge } from "@/components/StatusBadge";
import type { FirstWeekSummary } from "@/types/api";

const DAY_GROUPS = [
  { key: "day_0", label: "Day 0" },
  { key: "day_1", label: "Day 1" },
  { key: "day_2_3", label: "Days 2–3" },
  { key: "day_4_7", label: "Days 4–7" },
] as const;

interface FirstWeekCompanionProps {
  summary: FirstWeekSummary;
  onToggleTask: (taskKey: string, nextCompleted: boolean) => Promise<void>;
  updatingTaskKey: string | null;
}

export function FirstWeekCompanion({
  summary,
  onToggleTask,
  updatingTaskKey,
}: FirstWeekCompanionProps) {
  const [activeDay, setActiveDay] = useState<(typeof DAY_GROUPS)[number]["key"]>("day_0");

  const visibleTasks = summary.tasks.filter((task) => task.day_key === activeDay);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-600" />
            <h2 className="text-base font-semibold text-navy-900">
              First Seven Days Companion
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Guided arrival milestones for your first week in Chennai.
          </p>
        </div>

        <StatusBadge
          label={`${summary.completed_tasks}/${summary.total_tasks} completed (${summary.completion_percent}%)`}
          tone={summary.completion_percent === 100 ? "success" : "info"}
        />
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-accent-600 transition-all duration-200"
          style={{ width: `${summary.completion_percent}%` }}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {DAY_GROUPS.map((group) => {
          const groupTasks = summary.tasks.filter((t) => t.day_key === group.key);
          const doneCount = groupTasks.filter((t) => t.completed).length;
          const isSelected = activeDay === group.key;
          return (
            <button
              key={group.key}
              type="button"
              onClick={() => setActiveDay(group.key)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                isSelected
                  ? "border-saffron-500 bg-saffron-50 text-navy-900 ring-1 ring-saffron-400/60"
                  : "border-slate-200 bg-white text-navy-800 hover:bg-slate-50"
              }`}
            >
              <span>{group.label}</span>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                {doneCount}/{groupTasks.length}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-2.5">
        {visibleTasks.map((task) => {
          const isBusy = updatingTaskKey === task.task_key;
          const destinationRoute = task.recommended_category
            ? `${task.recommended_route}?category=${encodeURIComponent(
                task.recommended_category
              )}`
            : task.recommended_route;

          return (
            <div
              key={task.task_key}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center ${
                task.completed
                  ? "border-emerald-200 bg-emerald-50/40"
                  : "border-slate-200 bg-slate-50/50"
              }`}
            >
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onToggleTask(task.task_key, !task.completed)}
                className="flex flex-1 items-start gap-3 text-left disabled:opacity-60"
              >
                {task.completed ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                )}
                <div>
                  <p
                    className={`text-sm font-semibold ${
                      task.completed
                        ? "text-emerald-900 line-through"
                        : "text-navy-900"
                    }`}
                  >
                    {task.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    {task.description}
                  </p>
                </div>
              </button>

              <Link
                to={destinationRoute}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-600 hover:bg-slate-50 sm:self-center"
              >
                <span>Open</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })}
      </div>
    </section>
  );
}
