import { Image } from "@/components/ui/image";
import { cn } from "@/utils";

export function Cover({
  hash,
  className,
}: {
  hash: string;
  className?: string;
}) {
  return (
    <Image
      src={`/api/media?hash=${encodeURIComponent(hash)}`}
      className={cn(
        "aspect-video w-full shrink-0 rounded-lg bg-muted ring-1 ring-border",
        className
      )}
      alt=""
      delay={0}
      glass={false}
    />
  );
}
