import { CalendarPlusIcon, Clock3Icon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar } from "@/components/ui/avatar";
import type { RecordHistoryData } from "@/models/record-history";
import { cn } from "@/utils";
import { parseTimestamp } from "@/utils/time";

type HistoryEntryProps = {
  record: RecordHistoryData;
  kind: "created" | "updated";
  className?: string;
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatTime(timestamp: string, language: string) {
  const date = parseTimestamp(timestamp);
  if (!date) return "–";
  let formatter = formatters.get(language);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    formatters.set(language, formatter);
  }
  return formatter.format(date);
}

export function RecordTime({
  record,
  kind,
  className,
  label,
  hideLabel,
}: HistoryEntryProps & { label?: string; hideLabel?: boolean }) {
  const { t, i18n } = useTranslation();
  const timestamp = record[`${kind}_at`];
  const Icon = kind === "created" ? CalendarPlusIcon : Clock3Icon;
  return (
    <time
      dateTime={timestamp}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums",
        className
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span>
        <span className={hideLabel ? "sr-only" : undefined}>
          {label ?? t(`common:history.${kind}`)}{" "}
        </span>
        {formatTime(timestamp, i18n.resolvedLanguage ?? i18n.language)}
      </span>
    </time>
  );
}

export function RecordUser({
  record,
  kind,
  className,
  small,
}: HistoryEntryProps & { small?: boolean }) {
  const name = record[`${kind}_by_name`];
  if (!name) return null;
  const hash = record[`${kind}_by_avatar_hash`];
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 text-xs",
        className
      )}
    >
      <Avatar
        aria-hidden
        className={small ? "size-4" : "size-5"}
        src={hash && `/api/media?hash=${hash}`}
        fallback={name.charAt(0)}
      />
      <span className="truncate">{name}</span>
    </span>
  );
}

export function RecordHistory({
  record,
  inline = false,
}: {
  record: RecordHistoryData;
  inline?: boolean;
}) {
  function entry(kind: HistoryEntryProps["kind"]) {
    const prominent = !inline && kind === "updated";
    return (
      <span
        className={cn(
          "inline-flex min-w-0 items-center gap-1.5",
          prominent && "text-sm text-foreground"
        )}
      >
        <RecordTime record={record} kind={kind} hideLabel={prominent} />
        <RecordUser
          record={record}
          kind={kind}
          small={!prominent}
          className={cn("ml-1 max-w-36", prominent && "font-medium")}
        />
      </span>
    );
  }

  return (
    <div
      className={cn(
        "flex min-w-0 text-xs text-muted-foreground",
        inline ? "flex-wrap items-center gap-x-5 gap-y-2" : "flex-col gap-1.5"
      )}
    >
      {inline ? entry("created") : entry("updated")}
      {inline ? entry("updated") : entry("created")}
    </div>
  );
}
