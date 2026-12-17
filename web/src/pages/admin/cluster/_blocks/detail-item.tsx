import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function DetailItem({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="row-span-2 grid min-w-0 grid-rows-subgrid gap-y-1">
      <dt className="flex items-start gap-1.5 wrap-anywhere text-muted-foreground text-xs">
        <Icon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        {label}
      </dt>
      <dd className="wrap-anywhere pl-5 font-mono text-sm">{children}</dd>
    </div>
  );
}
