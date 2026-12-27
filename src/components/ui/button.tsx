"use client"

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  [
    /* Base */
    "group/button inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap",
    "text-sm font-semibold select-none",
    "rounded-full border border-transparent bg-clip-padding",
    /* Transitions — quick, never bouncy */
    "transition-[transform,background-color,border-color,color,opacity,box-shadow]",
    "duration-150 [transition-timing-function:var(--ease-out)]",
    /* Focus */
    "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    /* Press — scale down slightly like native buttons */
    "active:not-aria-[haspopup]:scale-[0.97]",
    /* Disabled */
    "disabled:pointer-events-none disabled:opacity-40",
    /* Icons */
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ].join(" "),
  {
    variants: {
      variant: {
        /* Filled — primary CTA */
        default:
          "bg-primary text-primary-foreground hover:bg-primary/88",
        /* Neutral fill — secondary action */
        secondary:
          "bg-[var(--sys-fill2)] text-foreground hover:bg-[var(--sys-fill)]",
        /* Quiet fill (the name is kept for its many callers) */
        outline:
          "bg-[var(--sys-fill)] text-foreground hover:bg-[var(--sys-fill2)]",
        /* Ghost — low emphasis */
        ghost:
          "text-ink2 hover:bg-[var(--sys-fill)] hover:text-foreground",
        /* Destructive — red tinted */
        destructive:
          "bg-destructive/12 text-destructive hover:bg-destructive/20",
        /* Link */
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        xs:      "h-7  gap-1   px-3   text-xs   [&_svg:not([class*='size-'])]:size-3",
        sm:      "h-9  gap-1.5 px-4   text-sm",
        default: "h-11 gap-2   px-5   text-[0.9375rem]",
        lg:      "h-14 gap-2   px-7   text-[1.0625rem] font-bold [&_svg:not([class*='size-'])]:size-5",
        icon:    "size-11 [&_svg:not([class*='size-'])]:size-5",
        "icon-xs":  "size-8  [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm":  "size-9",
        "icon-lg":  "size-14 [&_svg:not([class*='size-'])]:size-6",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
