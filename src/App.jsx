import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { Toaster, toast } from "sonner";
import {
  BellRing,
  Clipboard,
  HelpCircle,
  ListTodo,
  LogOut,
  Plus,
  Search,
  Volume2,
  VolumeX,
} from "lucide-react";

import { api, getStoredToken, getStoredUser, setStoredToken, setStoredUser } from "@/lib/api";
import {
  computeQuickTime,
  getTimeBucket,
  playReminderChime,
  STATUS_LABELS,
  STATUS_ORDER,
  toDatetimeLocalValue,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SpatialBackdrop } from "@/components/SpatialBackdrop";
import { AuthScreen } from "@/components/AuthScreen";
import { TaskCard } from "@/components/TaskCard";
import { NotificationCenter } from "@/components/NotificationCenter";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { ClipboardVault } from "@/components/ClipboardVault";

gsap.registerPlugin(ScrollTrigger);

const PREFS_KEY = "folio_ui_prefs_v2";
const REDUCED_MOTION =
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function isEditableElement(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);

  const [user, setUser] = useState(() => (getStoredToken() ? getStoredUser() : null));
  const [authChecking, setAuthChecking] = useState(() => Boolean(getStoredToken() && !getStoredUser()));

  const [tasks, setTasks] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [clipboardItems, setClipboardItems] = useState([]);
  const [activeSection, setActiveSection] = useState("tasks");

  const [filter, setFilter] = useState(initialPrefs.filter || "all");
  const [groupBy, setGroupBy] = useState(initialPrefs.groupBy || "time");
  const [sortBy, setSortBy] = useState(initialPrefs.sortBy || "due");
  const [search, setSearch] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(initialPrefs.soundEnabled ?? true);
  const [desktopAlerts, setDesktopAlerts] = useState(initialPrefs.desktopAlerts ?? false);

  const [quickTitle, setQuickTitle] = useState("");
  const [quickDueAt, setQuickDueAt] = useState(null);
  const [activeQuickPreset, setActiveQuickPreset] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [scrollProgress, setScrollProgress] = useState(0);
  const [selectionPill, setSelectionPill] = useState({ visible: false, x: 0, y: 0, text: "" });

  const quickInputRef = useRef(null);
  const workspaceRef = useRef(null);
  const lastSelectionRef = useRef("");
  const soundEnabledRef = useRef(soundEnabled);
  const desktopAlertsRef = useRef(desktopAlerts);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    desktopAlertsRef.current = desktopAlerts;
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ filter, groupBy, sortBy, soundEnabled, desktopAlerts })
      );
    } catch {
      // Ignore storage errors
    }
  }, [filter, groupBy, sortBy, soundEnabled, desktopAlerts]);

  /* ========================================================================
     AUTH BOOTSTRAP & DATA FETCHING (ZERO STATIC DATA)
     ======================================================================== */
  const fetchWorkspaceData = useCallback(async () => {
    const [tasksRes, notifRes, clipRes] = await Promise.allSettled([
      api.getTasks(),
      api.getNotifications(),
      api.getClipboard(),
    ]);
    if (tasksRes.status === "fulfilled") setTasks(tasksRes.value.tasks || []);
    if (notifRes.status === "fulfilled") setNotifications(notifRes.value.notifications || []);
    if (clipRes.status === "fulfilled") setClipboardItems(clipRes.value.items || []);
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }

    api
      .me()
      .then(async (res) => {
        setUser(res.user);
        setStoredUser(res.user);
        await fetchWorkspaceData();
      })
      .catch((err) => {
        if (err?.status === 401 || err?.status === 404) {
          setStoredToken(null);
          setStoredUser(null);
          setUser(null);
        } else {
          toast.error("Could not reach Folio server. Keeping your session active.");
        }
      })
      .finally(() => setAuthChecking(false));
  }, [fetchWorkspaceData]);

  /* ========================================================================
     REAL-TIME SSE STREAM FOR TASK STATUS & DUE NOTIFICATIONS
     ======================================================================== */
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;

    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);

    es.addEventListener("notification", (e) => {
      try {
        const notif = JSON.parse(e.data);
        setNotifications((prev) => [notif, ...prev.filter((n) => n.id !== notif.id)].slice(0, 50));

        if (notif.type === "task_due" || notif.type === "task_reminder") {
          toast.warning(notif.title, { description: notif.message });
          playReminderChime(soundEnabledRef.current, "deadline");
          if (
            desktopAlertsRef.current &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            new Notification(notif.title, { body: notif.message });
          }
        } else if (notif.type === "status_change") {
          toast.success(notif.title, { description: notif.message });
          playReminderChime(soundEnabledRef.current, "status");
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.addEventListener("task_due", () => {
      api.getTasks().then((r) => setTasks(r.tasks || [])).catch(() => {});
    });

    es.addEventListener("task_created", (e) => {
      try {
        const incoming = JSON.parse(e.data);
        setTasks((prev) => (prev.some((t) => t.id === incoming.id) ? prev : [incoming, ...prev]));
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.addEventListener("clipboard_added", (e) => {
      try {
        const item = JSON.parse(e.data);
        setClipboardItems((prev) => {
          if (prev.some((c) => c.id === item.id)) return prev;
          if (!item.stealth) {
            playReminderChime(soundEnabledRef.current, "copy");
          }
          return [item, ...prev];
        });
      } catch {
        // Ignore malformed SSE payload
      }
    });

    return () => es.close();
  }, [user]);

  /* ========================================================================
     LENIS SMOOTH SCROLL + GSAP SCROLLTRIGGER
     ======================================================================== */
  useEffect(() => {
    if (REDUCED_MOTION) {
      const onScroll = () => {
        const docH = document.documentElement.scrollHeight - window.innerHeight;
        setScrollProgress(docH > 0 ? window.scrollY / docH : 0);
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      return () => window.removeEventListener("scroll", onScroll);
    }

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    lenis.on("scroll", ({ progress }) => {
      ScrollTrigger.update();
      setScrollProgress(progress || 0);
    });

    const tick = (time) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [user]);

  /* ========================================================================
     TASK CRUD HANDLERS
     ======================================================================== */
  const handleAddTask = useCallback(async (title, dueAt = null, source = "manual") => {
    const clean = title.trim();
    if (!clean) return;
    try {
      const { task } = await api.createTask({ title: clean, dueAt, source });
      setTasks((prev) => (prev.some((t) => t.id === task.id) ? prev : [task, ...prev]));
      toast.success(source === "selection" ? "Captured selection as Todo task" : "Task added");
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  const handleSetStatus = useCallback(async (id, status) => {
    try {
      const { task } = await api.updateTask(id, { status });
      setTasks((prev) => prev.map((t) => (t.id === id ? task : t)));
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  const handleUpdateTitle = useCallback(async (id, title) => {
    setEditingId(null);
    try {
      const { task } = await api.updateTask(id, { title });
      setTasks((prev) => prev.map((t) => (t.id === id ? task : t)));
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  const handleUpdateDue = useCallback(async (id, dueAt) => {
    try {
      const { task } = await api.updateTask(id, { dueAt });
      setTasks((prev) => prev.map((t) => (t.id === id ? task : t)));
      toast.info(dueAt ? "Task schedule updated" : "Task schedule cleared");
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  const handleDeleteTask = useCallback(async (id) => {
    try {
      await api.deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  /* ========================================================================
     SELECTION CLIPBOARD CAPTURE & KEYBOARD SHORTCUTS
     ======================================================================== */
  const captureSelection = useCallback(async () => {
    const activeSel = window.getSelection()?.toString().trim().replace(/\s+/g, " ");
    const text = activeSel || lastSelectionRef.current;
    if (!text) {
      toast.info("Highlight any text first to save it to Clipboard Vault.");
      return;
    }
    try {
      const res = await api.createClipboardItem({
        kind: "text",
        content: text,
        captureMethod: "selection",
      });

      if (res?.duplicate) {
        toast.info("Item already in Clipboard Vault", {
          description: "A snippet with identical content already exists.",
          action: {
            label: "Save Anyway",
            onClick: async () => {
              try {
                const forced = await api.createClipboardItem({
                  kind: "text",
                  content: text,
                  captureMethod: "selection",
                  force: true,
                });
                if (forced?.item) {
                  setClipboardItems((prev) => [forced.item, ...prev]);
                  playReminderChime(soundEnabledRef.current, "copy");
                  toast.success("Saved duplicate to Clipboard Vault");
                }
              } catch (e) {
                toast.error(e.message);
              }
            },
          },
        });
      } else if (res?.item) {
        setClipboardItems((prev) => [res.item, ...prev]);
        playReminderChime(soundEnabledRef.current, "copy");
        toast.success("Saved selection to Clipboard Vault");
      }
    } catch (err) {
      toast.error(err.message || "Failed to save to clipboard");
    }

    window.getSelection()?.removeAllRanges();
    lastSelectionRef.current = "";
    setSelectionPill((p) => ({ ...p, visible: false }));
  }, []);

  useEffect(() => {
    if (!user) return;

    const updatePill = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || isEditableElement(document.activeElement)) {
        setSelectionPill((p) => (p.visible ? { ...p, visible: false } : p));
        return;
      }
      const text = sel.toString().trim().replace(/\s+/g, " ");
      if (text.length < 2) {
        setSelectionPill((p) => (p.visible ? { ...p, visible: false } : p));
        return;
      }
      lastSelectionRef.current = text;
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const x = Math.min(Math.max(rect.left + rect.width / 2, 110), window.innerWidth - 110);
      const y = Math.max(rect.top - 10, 52);
      setSelectionPill({ visible: true, x, y, text });
    };

    const onMouseUp = () => setTimeout(updatePill, 10);
    const onKeyUp = () => setTimeout(updatePill, 10);
    const onSelChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setSelectionPill((p) => (p.visible ? { ...p, visible: false } : p));
      }
    };

    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("selectionchange", onSelChange);
    return () => {
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("selectionchange", onSelChange);
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const onKeyDown = (e) => {
      const inInput = isEditableElement(document.activeElement);

      if (e.key === "Escape") {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (editingId) {
          setEditingId(null);
          return;
        }
        if (inInput) document.activeElement.blur();
        setSelectionPill((p) => ({ ...p, visible: false }));
        return;
      }

      if (e.altKey && e.shiftKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        captureSelection();
        return;
      }

      if (e.altKey && !e.shiftKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        quickInputRef.current?.focus();
        return;
      }

      if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        quickInputRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "1") setFilter("all");
      else if (e.key === "2") setFilter("todo");
      else if (e.key === "3") setFilter("progress");
      else if (e.key === "4") setFilter("done");
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [user, shortcutsOpen, editingId, captureSelection]);

  /* ========================================================================
     DERIVED STATE & GSAP SCROLLTRIGGER BUCKET REVEALS
     ======================================================================== */
  const counts = useMemo(() => {
    const c = { all: tasks.length, todo: 0, progress: 0, done: 0 };
    tasks.forEach((t) => {
      if (c[t.status] !== undefined) c[t.status]++;
    });
    return c;
  }, [tasks]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const visibleTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (filter !== "all" && t.status !== filter) return false;
      if (q && !t.title.toLowerCase().includes(q)) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "due") {
        const da = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
      } else if (sortBy === "status") {
        if (STATUS_ORDER[a.status] !== STATUS_ORDER[b.status]) {
          return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
        }
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return list;
  }, [tasks, filter, search, sortBy]);

  const buckets = useMemo(() => {
    const defs =
      groupBy === "time"
        ? [
            { key: "overdue", title: "Overdue", isOverdue: true },
            { key: "today", title: "Scheduled Today" },
            { key: "upcoming", title: "Upcoming" },
            { key: "unscheduled", title: "Unscheduled" },
          ]
        : [
            { key: "progress", title: "In Progress" },
            { key: "todo", title: "Todo" },
            { key: "done", title: "Done" },
          ];

    return defs
      .map((b) => ({
        ...b,
        items: visibleTasks.filter((t) =>
          groupBy === "time" ? getTimeBucket(t) === b.key : t.status === b.key
        ),
      }))
      .filter((b) => b.items.length > 0);
  }, [visibleTasks, groupBy]);

  useEffect(() => {
    if (REDUCED_MOTION || !workspaceRef.current) return;
    ScrollTrigger.getAll().forEach((st) => st.kill());

    const sections = workspaceRef.current.querySelectorAll(".task-bucket");
    sections.forEach((sec) => {
      const cards = sec.querySelectorAll(".task-card");
      if (!cards.length) return;
      gsap.fromTo(
        cards,
        { y: 12, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.3,
          stagger: 0.04,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: sec, start: "top 92%", once: true },
        }
      );
    });

    ScrollTrigger.refresh();
  }, [buckets]);

  async function toggleDesktopAlerts() {
    if (!("Notification" in window)) {
      toast.error("Browser desktop notifications are not supported here.");
      return;
    }
    if (Notification.permission === "default") {
      const perm = await Notification.requestPermission();
      const granted = perm === "granted";
      setDesktopAlerts(granted);
      toast[granted ? "success" : "info"](
        granted ? "Desktop notifications enabled" : "Desktop notification permission declined"
      );
    } else if (Notification.permission === "granted") {
      setDesktopAlerts((prev) => !prev);
    } else {
      toast.error("Notifications are blocked in your browser site settings.");
    }
  }

  function handleLogout() {
    setStoredToken(null);
    setStoredUser(null);
    setUser(null);
    setTasks([]);
    setNotifications([]);
    setClipboardItems([]);
  }

  const pctDone = counts.all ? Math.round((counts.done / counts.all) * 100) : 0;

  return (
    <>
      <SpatialBackdrop
        filter={filter}
        scrollProgress={scrollProgress}
        reducedMotion={REDUCED_MOTION}
      />

      {/* Scroll-linked Progress Bar */}
      <div className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-black/5 pointer-events-none">
        <div
          className="h-full w-full origin-left bg-gradient-to-r from-[#24478f] via-[#b45309] to-[#15803d]"
          style={{ transform: `scaleX(${scrollProgress})` }}
        />
      </div>

      <Toaster position="bottom-right" richColors closeButton />

      {authChecking ? (
        <div className="relative z-10 min-h-screen flex items-center justify-center">
          <p className="font-mono-code text-xs uppercase tracking-widest text-[#5c5952]">
            Restoring workspace…
          </p>
        </div>
      ) : !user ? (
        <AuthScreen
          onAuthenticated={async ({ token, user: authUser, emailStatus }) => {
            setStoredToken(token);
            setStoredUser(authUser);
            setUser(authUser);
            await fetchWorkspaceData();
            if (emailStatus?.sent) {
              toast.info(`Email sent to ${authUser.email}`, {
                description: emailStatus.previewUrl
                  ? "Using Ethereal test inbox (no SMTP configured)."
                  : "Check your inbox for confirmation.",
                action: emailStatus.previewUrl
                  ? {
                      label: "View Email",
                      onClick: () => window.open(emailStatus.previewUrl, "_blank", "noopener"),
                    }
                  : undefined,
              });
            }
          }}
        />
      ) : (
        <main className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 pt-7 pb-24">
          {/* Top Command Header */}
          <header className="glass-panel rounded-3xl p-5 sm:p-6 mb-4 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div className="flex items-baseline gap-3">
                <h1 className="font-serif-editorial text-3xl sm:text-4xl font-normal tracking-tight text-[#171614] m-0">
                  Folio
                </h1>
                <span className="font-mono-code text-[11px] uppercase tracking-widest text-[#5c5952]">
                  {user.name}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-black/[0.04] px-3 py-1 font-mono-code text-xs text-[#5c5952]">
                  <span className="h-2 w-2 rounded-full bg-[#15803d]" />
                  <span>
                    {counts.done}/{counts.all} Done ({pctDone}%)
                  </span>
                </div>

                <NotificationCenter
                  notifications={notifications}
                  unreadCount={unreadCount}
                  onMarkAllRead={async () => {
                    await api.markAllNotificationsRead();
                    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                  }}
                  onMarkRead={async (id) => {
                    await api.markNotificationRead(id);
                    setNotifications((prev) =>
                      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
                    );
                  }}
                  onClearAll={async () => {
                    await api.clearNotifications();
                    setNotifications([]);
                  }}
                />

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSoundEnabled((s) => !s)}
                  title="Toggle status & due sound chime"
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </Button>

                <Button
                  variant={desktopAlerts && Notification?.permission === "granted" ? "accent" : "secondary"}
                  size="sm"
                  onClick={toggleDesktopAlerts}
                  title="Toggle browser desktop notifications"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Desktop</span>
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShortcutsOpen(true)}
                  title="Keyboard shortcuts (?)"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </Button>

                <Button variant="ghost" size="sm" onClick={handleLogout} title="Sign out">
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>
              </div>
            </div>

            {/* Quick-Add Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickTitle.trim()) return;
                handleAddTask(quickTitle, quickDueAt, "manual");
                setQuickTitle("");
                setQuickDueAt(null);
                setActiveQuickPreset(null);
              }}
              className="space-y-3"
            >
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Input
                    ref={quickInputRef}
                    type="text"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Capture a concrete task…"
                    aria-label="New task title"
                    className="h-11 pr-20 text-[15px]"
                    required
                  />
                  <div className="hidden sm:flex items-center gap-1 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    <kbd className="rounded border border-black/10 bg-black/[0.04] px-1.5 py-0.5 font-mono-code text-[10px] text-[#5c5952]">
                      /
                    </kbd>
                    <kbd className="rounded border border-black/10 bg-black/[0.04] px-1.5 py-0.5 font-mono-code text-[10px] text-[#5c5952]">
                      Alt+T
                    </kbd>
                  </div>
                </div>
                <Button type="submit" variant="primary" size="lg" className="h-11 shrink-0">
                  <Plus className="w-4 h-4" />
                  Add Task
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-code text-[11px] uppercase tracking-wider text-[#5c5952] mr-1">
                  Due:
                </span>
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
                      setQuickDueAt(computeQuickTime(preset.key).toISOString());
                      setActiveQuickPreset(preset.key);
                    }}
                    className={cn(
                      "h-7 px-2.5 rounded-full border font-mono-code text-[11px] transition-colors cursor-pointer",
                      activeQuickPreset === preset.key
                        ? "bg-[#24478f] text-white border-[#24478f]"
                        : "bg-white/90 text-[#5c5952] border-black/10 hover:text-[#171614]"
                    )}
                  >
                    {preset.label}
                  </button>
                ))}

                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(quickDueAt)}
                  onChange={(e) => {
                    setQuickDueAt(e.target.value ? new Date(e.target.value).toISOString() : null);
                    setActiveQuickPreset(null);
                  }}
                  aria-label="Custom due date and time"
                  className="h-7 rounded-lg border border-black/10 bg-white/90 px-2 font-mono-code text-[11px] text-[#171614]"
                />

                {quickDueAt && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickDueAt(null);
                      setActiveQuickPreset(null);
                    }}
                    className="h-7 px-2.5 rounded-full border border-black/10 bg-white text-[11px] font-mono-code text-[#b91c1c] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </form>
          </header>

          {/* Primary Section Switcher: Tasks vs Unlimited Clipboard Vault */}
          <div className="flex items-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => setActiveSection("tasks")}
              className={cn(
                "inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-medium transition-all cursor-pointer border",
                activeSection === "tasks"
                  ? "bg-[#171614] text-white border-[#171614] shadow-xs"
                  : "glass-panel text-[#5c5952] hover:text-[#171614]"
              )}
            >
              <ListTodo className="w-3.5 h-3.5" />
              Tasks ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("clipboard")}
              className={cn(
                "inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-medium transition-all cursor-pointer border",
                activeSection === "clipboard"
                  ? "bg-[#171614] text-white border-[#171614] shadow-xs"
                  : "glass-panel text-[#5c5952] hover:text-[#171614]"
              )}
            >
              <Clipboard className="w-3.5 h-3.5" />
              Clipboard Vault ({clipboardItems.length})
            </button>
          </div>

          {activeSection === "clipboard" ? (
            <ClipboardVault
              items={clipboardItems}
              onDeleteItem={async (id) => {
                await api.deleteClipboardItem(id);
                setClipboardItems((prev) => prev.filter((c) => c.id !== id));
              }}
              onClearAll={async () => {
                await api.clearClipboard();
                setClipboardItems([]);
                toast.info("Cleared clipboard vault");
              }}
              onConvertToTask={async (taskOrTitle) => {
                if (typeof taskOrTitle === "object" && taskOrTitle?.id) {
                  setTasks((prev) => (prev.some((t) => t.id === taskOrTitle.id) ? prev : [taskOrTitle, ...prev]));
                } else if (typeof taskOrTitle === "string") {
                  await handleAddTask(taskOrTitle, null, "selection");
                }
                setActiveSection("tasks");
              }}
              onUpdateItem={(updatedItem) => {
                setClipboardItems((prev) =>
                  prev.map((c) => (c.id === updatedItem.id ? updatedItem : c))
                );
              }}
            />
          ) : (
            <>
              {/* Filter & View Bar */}
              <section className="glass-panel rounded-2xl p-3 mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter tasks by status">
              {[
                { key: "all", label: "All", count: counts.all },
                { key: "todo", label: "Todo", count: counts.todo },
                { key: "progress", label: "In Progress", count: counts.progress },
                { key: "done", label: "Done", count: counts.done },
              ].map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium transition-all cursor-pointer",
                      active
                        ? "bg-white text-[#171614] border border-black/10 shadow-xs"
                        : "text-[#5c5952] hover:text-[#171614] hover:bg-black/[0.04]"
                    )}
                  >
                    {tab.label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 font-mono-code text-[10px]",
                        active
                          ? "bg-[#24478f]/10 text-[#24478f]"
                          : "bg-black/[0.06] text-[#5c5952]"
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8a867d] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tasks…"
                  aria-label="Search tasks"
                  className="h-8 w-44 rounded-lg border border-black/10 bg-white/95 pl-8 pr-2.5 text-xs text-[#171614] focus:outline-none focus:border-[#24478f]"
                />
              </div>

              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value)}
                aria-label="Group tasks by"
                className="h-8 rounded-lg border border-black/10 bg-white/95 px-2 text-xs text-[#171614] cursor-pointer"
              >
                <option value="time">Group: By Time</option>
                <option value="status">Group: By Status</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort tasks by"
                className="h-8 rounded-lg border border-black/10 bg-white/95 px-2 text-xs text-[#171614] cursor-pointer"
              >
                <option value="due">Sort: Due Time</option>
                <option value="created">Sort: Newest</option>
                <option value="status">Sort: Status</option>
              </select>
            </div>
          </section>

          {/* Task Workspace */}
          <section ref={workspaceRef} className="space-y-6" aria-label="Task list">
            {buckets.length === 0 ? (
              <div className="glass-panel rounded-3xl py-14 px-6 text-center">
                <h2 className="font-serif-editorial text-2xl font-normal text-[#171614] m-0">
                  {tasks.length === 0 ? "Your workspace is empty" : "No tasks match this filter"}
                </h2>
                <p className="mt-1.5 text-sm text-[#5c5952]">
                  {tasks.length === 0
                    ? "Press / to add your first database-backed task above."
                    : "Try switching status filters or clearing your search query."}
                </p>
              </div>
            ) : (
              buckets.map((bucket) => (
                <div key={bucket.key} className="task-bucket space-y-2.5">
                  <div className="flex items-center justify-between border-b border-black/10 pb-1.5 px-1">
                    <h2
                      className={cn(
                        "font-serif-editorial text-2xl font-normal m-0",
                        bucket.isOverdue ? "text-[#b91c1c]" : "text-[#171614]"
                      )}
                    >
                      {bucket.title}
                    </h2>
                    <span className="font-mono-code text-xs text-[#5c5952]">
                      {bucket.items.length} {bucket.items.length === 1 ? "task" : "tasks"}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {bucket.items.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        isEditing={editingId === task.id}
                        onStartEdit={(id) => setEditingId(id)}
                        onCancelEdit={() => setEditingId(null)}
                        onUpdateTitle={handleUpdateTitle}
                        onSetStatus={handleSetStatus}
                        onUpdateDue={handleUpdateDue}
                        onDelete={handleDeleteTask}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </section>
            </>
          )}
        </main>
      )}

      {/* Floating Selection Capture Pill */}
      {selectionPill.visible && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={captureSelection}
          style={{ left: `${selectionPill.x}px`, top: `${selectionPill.y}px` }}
          className="fixed z-50 -translate-x-1/2 -translate-y-full inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#171614] px-3.5 py-1.5 text-xs font-medium text-white shadow-xl cursor-pointer"
        >
          <span>+ Save to Clipboard</span>
          <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono-code text-[10px]">
            Alt+Shift+T
          </kbd>
        </button>
      )}

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  );
}

