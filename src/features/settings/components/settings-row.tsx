"use client";

import type { ReactNode } from "react";
import Link from "@/components/app-link";
import { ChevronRight, type LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
  label: string;
  href?: string;
  onClick?: () => void;
  trailing?: ReactNode;
};

export function SettingsRow({ icon: Icon, label, href, onClick, trailing }: Props) {
  const content = (
    <>
      <Icon className="h-6 w-6 shrink-0 text-ink2" strokeWidth={1.9} />
      <span className="flex-1 text-left text-[1.0625rem] font-semibold">{label}</span>
      {trailing ?? <ChevronRight className="h-5 w-5 shrink-0 text-ink3" />}
    </>
  );
  const className = "ios-row w-full active:bg-[var(--sys-fill)]";
  if (href)
    return (
      <Link href={href} className={className}>
        {content}
      </Link>
    );
  return (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
}
