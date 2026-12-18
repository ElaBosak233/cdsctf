import type { LucideIcon } from "lucide-react";

export function ClusterPageTitle({
  icon: Icon,
  title,
}: {
  icon: LucideIcon;
  title: string;
}) {
  return (
    <h1 className="flex items-center gap-3 font-semibold text-lg">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-badge bg-primary/10 text-primary">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      {title}
    </h1>
  );
}
