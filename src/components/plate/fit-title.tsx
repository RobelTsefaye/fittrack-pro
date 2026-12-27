import type { ElementType } from "react";
import { cn } from "@/lib/utils";

/** Length of a word in average letters: W and M take up about half as much again. */
const widthOf = (word: string) => word.length + 0.5 * (word.match(/[wm]/gi)?.length ?? 0);

/**
 * A name set as wide as its container allows (see `.fit-title`): short split names
 * become huge, long ones shrink or break into two lines instead of overflowing.
 */
export function FitTitle({
  children,
  as: Tag = "h1",
  className,
  max = 104,
}: {
  children: string;
  as?: ElementType;
  className?: string;
  /** Largest font size in px. */
  max?: number;
}) {
  const words = children.trim().split(/\s+/);
  const longest = Math.max(...words.map(widthOf), 1);
  const len = words.length > 1 ? Math.max(longest, Math.ceil(children.trim().length / 2) + 1) : longest;
  return (
    <Tag
      className={cn("fit-title", className)}
      style={{ ["--len" as string]: Math.max(3, len), ["--max" as string]: `${max}px` }}
    >
      <span>{children}</span>
    </Tag>
  );
}
