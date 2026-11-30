import React from "react";
import { cn } from "../../lib/utils";

export const Input = React.forwardRef(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        "w-full rounded-xl border border-black/15 bg-white/95 px-3.5 py-2 text-sm text-[#171614] placeholder:text-[#8a867d] transition-all focus:outline-none focus:border-[#24478f] focus:ring-2 focus:ring-[#24478f]/15 disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
});

