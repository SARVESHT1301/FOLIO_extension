import React from "react";
import { Bell, CheckCheck, Clock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function NotificationCenter({
  notifications,
  unreadCount,
  onMarkAllRead,
  onMarkRead,
  onClearAll,
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" className="relative" title="Task status notifications">
          <Bell className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Notifications</span>
          {unreadCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#24478f] px-1 font-mono-code text-[10px] text-white">
              {unreadCount}
            </span>
          )}
        </Button>
      </DialogTrigger>

      <DialogContent
        title="Task Notifications"
        description="Live status transitions and due-time alerts saved to your account."
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="font-mono-code text-xs text-[#5c5952]">
            {unreadCount} unread
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={onMarkAllRead}
              disabled={unreadCount === 0}
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={onClearAll}
              disabled={notifications.length === 0}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </Button>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
          {notifications.length === 0 ? (
            <div className="rounded-xl border border-dashed border-black/15 py-10 text-center text-sm text-[#5c5952]">
              No notifications yet. Status updates and due reminders appear here.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => !n.read && onMarkRead(n.id)}
                className={cn(
                  "rounded-xl border p-3 transition-colors cursor-pointer",
                  n.read
                    ? "border-black/8 bg-white/60 text-[#5c5952]"
                    : "border-[#24478f]/30 bg-[#24478f]/[0.05] text-[#171614]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{n.title}</span>
                  <span className="inline-flex items-center gap-1 font-mono-code text-[10px] text-[#8a867d]">
                    <Clock className="w-3 h-3" />
                    {new Date(n.createdAt).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed">{n.message}</p>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

