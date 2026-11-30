import React from "react";
import { cn } from "../../lib/utils";

const VARIANTS = {
  primary: "bg-[#171614] text-[#fcfbf8] hover:bg-[#2c2a26] shadow-sm",
  secondary: "bg-white/90 text-[#171614] border border-black/10 hover:bg-white hover:border-black/20",
  ghost: "bg-transparent text-[#5c5952] hover:bg-black/5 hover:text-[#171614]",
  danger: "bg-transparent text-[#5c5952] hover:bg-red-50 hover:text-[#b91c1c]",
  accent: "bg-[#24478f] text-white hover:bg-[#1d3a75] shadow-sm",
};

const SIZES = {
  sm: "h-8 px-2.5 text-xs rounded-lg",
  md: "h-9 px-3.5 text-sm rounded-lg",
  lg: "h-11 px-5 text-sm rounded-xl",
  icon: "h-9 w-9 p-0 rounded-lg",
};

export const Button = React.forwardRef(function Button(
  { className, variant = "secondary", size = "md", type = "button", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 font-medium transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none active:translate-y-[0.5px] focus-visible:outline-2 focus-visible:outline-[#24478f] focus-visible:outline-offset-2",
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    />
  );
});

