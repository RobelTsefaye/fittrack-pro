import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** The system's own picker (a wheel on iPhone), dressed like `Input`. */
export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <span className={cn("relative block", className)}>
      <select
        className="h-13 w-full cursor-pointer appearance-none truncate rounded-[18px] border-2 border-transparent bg-[var(--sys-fill)] pl-4 pr-10 text-base font-medium outline-none transition-[border-color] duration-150 focus-visible:border-foreground"
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink3" />
    </span>
  );
}
