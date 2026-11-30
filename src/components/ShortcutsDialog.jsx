import React from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const SHORTCUTS = [
  { label: "Focus quick-add task input", keys: ["/", "Alt+T"] },
  { label: "Save highlighted selection to Clipboard Vault", keys: ["Alt+Shift+T"] },
  { label: "Filter: All / Todo / In Progress / Done", keys: ["1", "2", "3", "4"] },
  { label: "Toggle this shortcuts modal", keys: ["?"] },
  { label: "Close modal, cancel edit, or clear focus", keys: ["Escape"] },
];

export function ShortcutsDialog({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Keyboard Shortcuts"
        description="Navigate, capture, and filter tasks without leaving the keyboard."
      >
        <ul className="space-y-3 m-0 p-0 list-none">
          {SHORTCUTS.map((item) => (
            <li
              key={item.label}
              className="flex items-center justify-between gap-4 text-sm text-[#5c5952]"
            >
              <span>{item.label}</span>
              <div className="flex items-center gap-1 shrink-0">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded border border-black/15 bg-black/[0.04] px-1.5 py-0.5 font-mono-code text-[11px] text-[#171614]"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

