import React, { useEffect, useRef, useState } from "react";
import { CalendarClock, Check, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  computeQuickTime,
  formatDueBadge,
  NEXT_STATUS,
  STATUS_LABELS,
  toDatetimeLocalValue,
} from "@/lib/time";

export function TaskCard({
  task,
  isEditing,
  onStartEdit,
  onCancelEdit,
  onUpdateTitle,
  onSetStatus,
  onUpdateDue,
  onDelete,
}) {
  const [draftTitle, setDraftTitle] = useState(task.title);
  const [showSchedule, setShowSchedule] = useState(false);
  const editInputRef = useRef(null);

  useEffect(() => {
    setDraftTitle(task.title);
  }, [task.title]);

  useEffect(() => {
    if (isEditing && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [isEditing]);

  const dueInfo = formatDueBadge(task.dueAt, task.status);
  const isOverdue = dueInfo?.urgency === "overdue";

  function commitEdit() {
    const clean = draftTitle.trim();
    if (clean && clean !== task.title) {
      onUpdateTitle(task.id, clean);
    } else {
      onCancelEdit();
    }
  }

  return (
    <article
      data-task-id={task.id}
      className={cn(
        "task-card rounded-2xl border p-4 transition-all duration-150 shadow-xs hover:shadow-md",
        isOverdue
          ? "border-red-300/80 bg-gradient-to-b from-red-50/90 to-white/95"
          : "border-black/10 bg-white/95",
        task.status === "done" && "opacity-75 bg-[#faf8f4]/80"
      )}
    >
      <div className="flex flex-wrap sm:flex-nowrap items-start gap-3">
        {/* One-click Status Orb */}
        <button
          type="button"
          onClick={() => onSetStatus(task.id, NEXT_STATUS[task.status] || "todo")}
          title={`Cycle status (currently ${STATUS_LABELS[task.status]})`}
          aria-label={`Cycle status for ${task.title}, currently ${STATUS_LABELS[task.status]}`}
          className={cn(
            "mt-0.5 h-6 w-6 shrink-0 rounded-full border-2 grid place-items-center transition-all cursor-pointer",
            task.status === "todo" && "border-[#475569] hover:bg-slate-100",
            task.status === "progress" && "border-[#b45309] bg-amber-50",
            task.status === "done" && "border-[#15803d] bg-[#15803d] text-white"
          )}
        >
          {task.status === "progress" && (
            <span className="h-2 w-2 rounded-full bg-[#b45309]" />
          )}
          {task.status === "done" && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        </button>

        {/* Title & Metadata */}
        <div className="flex-1 min-w-0">
          {isEditing ? (
            <input
              ref={editInputRef}
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitEdit();
                } else if (e.key === "Escape") {
                  setDraftTitle(task.title);
                  onCancelEdit();
                }
              }}
              aria-label="Edit task title"
              className="w-full rounded-lg border border-[#24478f] bg-white px-2.5 py-1 text-sm font-medium text-[#171614] focus:outline-none"
            />
          ) : (
            <p
              onDoubleClick={() => onStartEdit(task.id)}
              title="Double-click to edit"
              className={cn(
                "m-0 text-[15px] font-medium text-[#171614] break-words cursor-text",
                task.status === "done" && "line-through text-[#5c5952]"
              )}
            >
              {task.title}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            {/* Explicit Status Segmented Pills */}
            <div
              role="group"
              aria-label="Set task status"
              className="inline-flex rounded-full border border-black/10 bg-black/[0.03] p-0.5 gap-0.5"
            >
              {["todo", "progress", "done"].map((st) => {
                const active = task.status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onSetStatus(task.id, st)}
                    className={cn(
                      "px-2.5 py-0.5 rounded-full font-mono-code text-[11px] transition-all cursor-pointer",
                      !active && "text-[#5c5952] hover:text-[#171614]",
                      active && st === "todo" && "bg-[#475569] text-white",
                      active && st === "progress" && "bg-[#b45309] text-white",
                      active && st === "done" && "bg-[#15803d] text-white"
                    )}
                  >
                    {STATUS_LABELS[st]}
                  </button>
                );
              })}
            </div>

            {dueInfo && (
              <span
                title={dueInfo.fullTitle}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono-code text-[11px]",
                  dueInfo.urgency === "overdue" &&
                    "bg-red-50 border-red-200 text-[#b91c1c] font-medium",
                  dueInfo.urgency === "soon" &&
                    "bg-amber-50 border-amber-200 text-[#b45309]",
                  dueInfo.urgency === "normal" &&
                    "bg-stone-100 border-black/10 text-[#5c5952]"
                )}
              >
                <CalendarClock className="w-3 h-3" />
                {dueInfo.text}
              </span>
            )}

            {task.source === "selection" && (
              <span className="rounded-full bg-[#24478f]/10 px-2 py-0.5 font-mono-code text-[10px] text-[#24478f]">
                Captured
              </span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 ml-auto shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowSchedule((prev) => !prev)}
            title="Schedule or update due time"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{task.dueAt ? "Reschedule" : "Time"}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onStartEdit(task.id)}
            title="Edit task"
          >
            <Pencil className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => onDelete(task.id)}
            title="Delete task"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Expandable Schedule Chips */}
      {showSchedule && (
        <div className="mt-3 pt-3 border-t border-dashed border-black/10 flex flex-wrap items-center gap-1.5">
          {[
            { key: "30m", label: "+30m" },
            { key: "1h", label: "+1h" },
            { key: "tonight", label: "Tonight 7 PM" },
            { key: "tomorrow", label: "Tomorrow 9 AM" },
          ].map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => {
                onUpdateDue(task.id, computeQuickTime(preset.key).toISOString());
                setShowSchedule(false);
              }}
              className="h-7 px-2.5 rounded-full border border-black/10 bg-white text-xs font-mono-code text-[#5c5952] hover:text-[#171614] hover:border-black/25 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}

          <input
            type="datetime-local"
            defaultValue={toDatetimeLocalValue(task.dueAt)}
            onChange={(e) => {
              if (e.target.value) {
                onUpdateDue(task.id, new Date(e.target.value).toISOString());
                setShowSchedule(false);
              }
            }}
            className="h-7 rounded-lg border border-black/15 bg-white px-2 text-xs font-mono-code text-[#171614]"
          />

          {task.dueAt && (
            <button
              type="button"
              onClick={() => {
                onUpdateDue(task.id, null);
                setShowSchedule(false);
              }}
              className="h-7 px-2.5 rounded-full border border-black/10 bg-white text-xs font-mono-code text-[#b91c1c] hover:bg-red-50 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      )}
    </article>
  );
}

