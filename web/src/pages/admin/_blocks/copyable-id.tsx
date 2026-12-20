import { ClipboardCheckIcon, ClipboardCopyIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useClipboard } from "@/hooks/use-clipboard";

export function CopyableId({ id }: { id: number }) {
  const { t } = useTranslation();
  const { isCopied, copyToClipboard } = useClipboard();
  const label = t("common:tooltip.copy");

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono">
      #{id}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              square
              size="sm"
              variant="ghost"
              icon={isCopied ? <ClipboardCheckIcon /> : <ClipboardCopyIcon />}
              className="size-6 shrink-0 text-muted-foreground"
              aria-label={label}
              onClick={() => copyToClipboard(String(id))}
            />
          }
        />
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </span>
  );
}
