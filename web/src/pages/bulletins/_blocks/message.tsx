import { MegaphoneIcon } from "lucide-react";

export function Message({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex min-h-56 flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
    >
      <MegaphoneIcon aria-hidden className="size-8 opacity-50" />
      {children}
    </div>
  );
}
