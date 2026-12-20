import { BookOpenIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { cn } from "@/utils";
import { getCategory } from "@/utils/category";

export function ChallengeChip({
  title,
  categoryId,
  className,
}: {
  title: string;
  categoryId?: number;
  className?: string;
}) {
  const category = categoryId == null ? undefined : getCategory(categoryId);
  const Icon = category?.icon ?? BookOpenIcon;

  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
        "bg-[color-mix(in_oklab,var(--color-cat)_10%,var(--card))]",
        "border-[color-mix(in_oklab,var(--color-cat)_24%,transparent)]",
        "text-[color-mix(in_oklab,var(--color-cat)_88%,var(--foreground))]",
        "dark:bg-[color-mix(in_oklab,var(--color-cat)_20%,var(--card))]",
        "dark:border-[color-mix(in_oklab,var(--color-cat)_38%,transparent)]",
        "dark:text-[color-mix(in_oklab,var(--color-cat)_62%,white)]",
        className
      )}
      style={
        {
          "--color-cat": category?.color ?? "var(--muted-foreground)",
        } as CSSProperties
      }
    >
      <Icon
        className="size-3 shrink-0"
        aria-label={category?.name?.toUpperCase()}
        aria-hidden={!category?.name}
      />
      <span className="truncate">{title}</span>
    </span>
  );
}
