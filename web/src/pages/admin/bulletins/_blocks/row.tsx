import {
  ClipboardCheckIcon,
  ClipboardCopyIcon,
  MegaphoneIcon,
} from "lucide-react";
import { useOptimistic } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RecordHistory } from "@/components/widgets/record-history";
import { useClipboard } from "@/hooks/use-clipboard";
import type { BulletinSummary } from "@/models/bulletin";
import { Cover } from "@/pages/bulletins/_blocks/cover";
import { PinnedBadge } from "@/pages/bulletins/_blocks/pinned-badge";
import { BulletinActions } from "./actions";
import { BulletinStatus } from "./status";

export function BulletinRow({ bulletin }: { bulletin: BulletinSummary }) {
  const { t } = useTranslation();
  const { isCopied, copyToClipboard } = useClipboard();
  const [status, setStatus] = useOptimistic({
    published: bulletin.published,
    pinned: !!bulletin.pinned_at,
  });
  return (
    <TableRow className="[&>td]:py-3 @max-[55rem]:grid @max-[55rem]:grid-cols-[minmax(0,1fr)_auto] @max-[55rem]:items-center @max-[55rem]:gap-x-2 @max-[55rem]:gap-y-2 @max-[55rem]:p-4 @max-[55rem]:[&>td]:p-0">
      <TableCell className="min-w-0 @max-[55rem]:col-span-2">
        <div className="flex min-w-0 items-center gap-3">
          {bulletin.cover_hash ? (
            <Cover
              hash={bulletin.cover_hash}
              className="w-20 @max-[24rem]:w-16"
            />
          ) : (
            <span className="flex aspect-video w-20 shrink-0 items-center justify-center rounded-lg bg-primary/5 text-muted-foreground @max-[24rem]:w-16">
              <MegaphoneIcon aria-hidden className="size-4" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <Link
              to={`/admin/bulletins/${bulletin.id}`}
              className="line-clamp-2 wrap-anywhere text-sm font-semibold underline-offset-4 hover:underline"
            >
              {bulletin.title}
            </Link>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-mono">#{bulletin.id}</span>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      square
                      size="sm"
                      variant="ghost"
                      icon={
                        isCopied ? (
                          <ClipboardCheckIcon />
                        ) : (
                          <ClipboardCopyIcon />
                        )
                      }
                      className="size-6 shrink-0 text-muted-foreground"
                      aria-label={t("common:tooltip.copy")}
                      onClick={() => copyToClipboard(String(bulletin.id))}
                    />
                  }
                />
                <TooltipContent>{t("common:tooltip.copy")}</TooltipContent>
              </Tooltip>
              {status.pinned && <PinnedBadge />}
            </div>
          </div>
        </div>
      </TableCell>
      <TableCell className="@max-[55rem]:row-start-3">
        <BulletinStatus published={status.published} />
      </TableCell>
      <TableCell className="min-w-0 @max-[55rem]:col-span-2 @max-[55rem]:row-start-2">
        <RecordHistory record={bulletin} />
      </TableCell>
      <TableCell className="@max-[55rem]:col-start-2 @max-[55rem]:row-start-3">
        <BulletinActions bulletin={bulletin} onStatusChange={setStatus} />
      </TableCell>
    </TableRow>
  );
}
