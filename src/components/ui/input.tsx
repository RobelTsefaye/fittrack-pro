import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        /* Size & shape */
        "h-13 w-full min-w-0 rounded-[18px]",
        "border-2 border-transparent bg-[var(--sys-fill)] px-4 py-2",
        "text-base font-medium text-foreground placeholder:font-normal placeholder:text-ink3",
        /* Focus */
        "outline-none transition-[border-color,background-color] duration-150",
        "focus-visible:border-foreground",
        /* Disabled */
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40",
        /* Error */
        "aria-invalid:border-destructive",
        /* File */
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export { Input }
