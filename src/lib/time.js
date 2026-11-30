export const STATUS_LABELS = {
  todo: "Todo",
  progress: "In Progress",
  done: "Done",
};

export const NEXT_STATUS = {
  todo: "progress",
  progress: "done",
  done: "todo",
};

export const STATUS_ORDER = {
  progress: 0,
  todo: 1,
  done: 2,
};

export function computeQuickTime(preset) {
  const now = new Date();
  if (preset === "30m") return new Date(now.getTime() + 30 * 60 * 1000);
  if (preset === "1h") return new Date(now.getTime() + 60 * 60 * 1000);
  if (preset === "tonight") {
    const d = new Date(now);
    d.setHours(19, 0, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d;
  }
  if (preset === "tomorrow") {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d;
  }
  return null;
}

export function toDatetimeLocalValue(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDueBadge(isoString, status) {
  if (!isoString) return null;
  const target = new Date(isoString);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const diffMin = Math.round(diffMs / 60000);

  const timeStr = target.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const sameDay =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    target.getFullYear() === tomorrow.getFullYear() &&
    target.getMonth() === tomorrow.getMonth() &&
    target.getDate() === tomorrow.getDate();

  const datePrefix = sameDay
    ? "Today"
    : isTomorrow
    ? "Tomorrow"
    : target.toLocaleDateString([], { month: "short", day: "numeric" });

  let text = `${datePrefix} · ${timeStr}`;
  let urgency = "normal";

  if (status !== "done" && diffMs < 0) {
    urgency = "overdue";
    const absMin = Math.abs(diffMin);
    if (absMin < 60) text = `Overdue ${absMin}m`;
    else if (absMin < 1440) text = `Overdue ${Math.round(absMin / 60)}h`;
    else text = `Overdue ${Math.round(absMin / 1440)}d`;
  } else if (diffMin >= 0 && diffMin <= 60) {
    urgency = status !== "done" ? "soon" : "normal";
    text = diffMin === 0 ? "Due now" : `In ${diffMin}m`;
  }

  return { text, fullTitle: `${datePrefix} at ${timeStr}`, urgency };
}

export function getTimeBucket(task) {
  if (!task.dueAt) return "unscheduled";
  const due = new Date(task.dueAt);
  if (Number.isNaN(due.getTime())) return "unscheduled";

  const now = new Date();
  if (task.status !== "done" && due.getTime() < now.getTime()) return "overdue";

  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  if (due.getTime() <= endOfToday.getTime()) return "today";

  return "upcoming";
}

export function playReminderChime(enabled, kind = "deadline") {
  if (!enabled) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (kind === "copy") {
      // Crisp, tactile two-note confirmation sound for copied text/images
      [659.25, 880.0].forEach((freq, idx) => {
        const start = now + idx * 0.08;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.08, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.28);
      });
      return;
    }

    // Longer, unmistakable 3-pulse resonant bell (~3.6s) for deadline/due alerts;
    // crisp 2-note chime (~1.1s) for status changes.
    const pulses = kind === "status" ? [0] : [0, 1.15, 2.3];
    const notes = kind === "status" ? [523.25, 659.25] : [587.33, 739.99, 880.0];

    pulses.forEach((pulseOffset) => {
      notes.forEach((freq, idx) => {
        const start = now + pulseOffset + idx * 0.14;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.11, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.95);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 1.0);
      });
    });
  } catch {
    // Ignore autoplay errors
  }
}

