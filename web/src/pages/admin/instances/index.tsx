import { useQuery } from "@tanstack/react-query";
import {
  ActivityIcon,
  AlertCircleIcon,
  InfoIcon,
  RefreshCwIcon,
  SearchIcon,
  ServerIcon,
  SquareIcon,
} from "lucide-react";
import {
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type AdminInstance,
  getAdminInstances,
} from "@/api/management/instances";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldIcon } from "@/components/ui/field";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Pagination } from "@/components/ui/pagination";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TextField } from "@/components/ui/text-field";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useTickerTime } from "@/hooks/use-ticker-time";
import type { InstanceState } from "@/models/instance";
import { useConfigStore } from "@/storages/config";
import { secondsUntil } from "@/utils/time";
import { InstanceDialog, type Selection } from "./instance-dialog";
import { InstanceChallenge, InstanceOwner } from "./instance-labels";

const statusColors = {
  starting: "bg-info/10 text-info",
  running: "bg-success/10 text-success",
  unhealthy: "bg-warning/10 text-warning",
  succeeded: "bg-muted text-muted-foreground",
  failed: "bg-error/10 text-error",
  stopping: "bg-warning/10 text-warning",
  unknown: "bg-muted text-muted-foreground",
} satisfies Record<InstanceState, string>;
const states = Object.keys(statusColors) as InstanceState[];
const pageSize = 20;
const params = {
  q: parseAsString.withDefault(""),
  node: parseAsString.withDefault(""),
  state: parseAsStringLiteral(states),
  page: parseAsInteger.withDefault(1),
};

function remainingTime(instance: AdminInstance, now: Date) {
  const remaining = secondsUntil(instance.expires_at, now);
  if (remaining == null || instance.state === "stopping") return "—";
  const seconds = Math.max(remaining, 0);
  return [
    Math.floor(seconds / 3600),
    Math.floor((seconds % 3600) / 60),
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function InstanceRows({
  instances,
  onSelect,
}: {
  instances: AdminInstance[];
  onSelect: (selection: Selection) => void;
}) {
  const { t } = useTranslation();
  const now = useTickerTime();
  return instances.map((instance) => {
    const { id, state } = instance;
    return (
      <TableRow key={id} className="[&>td]:py-3">
        <TableCell className="@max-2xl:px-2">
          <InstanceChallenge instance={instance} />
          <div className="mt-1 @2xl:hidden">
            <InstanceOwner instance={instance} variant="compact" />
          </div>
        </TableCell>
        <TableCell className="hidden @2xl:table-cell">
          <InstanceOwner instance={instance} />
        </TableCell>
        <TableCell className="px-2 @2xl:px-4">
          <Badge variant="tonal" className={statusColors[state]}>
            {t(`instance:states.${state}`)}
          </Badge>
        </TableCell>
        <TableCell
          className="hidden truncate font-mono text-xs @4xl:table-cell"
          title={instance.node_name ?? undefined}
        >
          {instance.node_name || "—"}
        </TableCell>
        <TableCell className="hidden font-mono tabular-nums @lg:table-cell">
          {remainingTime(instance, now)}
        </TableCell>
        <TableCell className="px-2 @2xl:px-3">
          <div className="flex justify-end gap-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="sm"
                    square
                    icon={<InfoIcon />}
                    aria-label={t("instance:management.details")}
                    onClick={() => onSelect({ id, action: "details" })}
                  />
                }
              />
              <TooltipContent>
                {t("instance:management.details")}
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="sm"
                    square
                    level="error"
                    icon={<SquareIcon />}
                    disabled={!instance.can_stop || state === "stopping"}
                    aria-label={t("instance:actions.stop._")}
                    onClick={() => onSelect({ id, action: "stop" })}
                  />
                }
              />
              <TooltipContent>{t("instance:actions.stop._")}</TooltipContent>
            </Tooltip>
          </div>
        </TableCell>
      </TableRow>
    );
  });
}

export default function Index() {
  const { t } = useTranslation();
  const title = useConfigStore((s) => s.config?.meta?.title);
  const [{ q, state, node, page }, setParams] = useQueryStates(params);
  const [selection, setSelection] = useState<Selection>();
  const query = useQuery({
    queryKey: ["admin", "instances"],
    queryFn: getAdminInstances,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: false,
    meta: { suppressErrorToast: true },
  });
  const nodes = useMemo(() => {
    const values = new Set<string>();
    if (node) values.add(node);
    for (const instance of query.data?.instances ?? []) {
      if (instance.node_name) values.add(instance.node_name);
    }
    return [...values].sort();
  }, [query.data, node]);
  const filtered = useMemo(() => {
    const search = q.trim().toLowerCase();
    return (query.data?.instances ?? []).filter((instance) => {
      if (node && instance.node_name !== node) return false;
      if (state && instance.state !== state) return false;
      if (!search) return true;
      return [
        instance.id,
        instance.challenge_title,
        instance.team_name,
        instance.user_name,
        `#${instance.challenge_id}`,
        `#${instance.user_id}`,
        instance.team_id ? `#${instance.team_id}` : undefined,
      ].some((value) => value?.toLowerCase().includes(search));
    });
  }, [query.data, node, state, q]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.max(1, Math.min(page, pages));
  const selected =
    selection &&
    query.data?.instances.find((instance) => instance.id === selection.id);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 sm:p-6 lg:p-8">
      <title>{`${t("instance:management._")} - ${title}`}</title>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto]">
        <Field size="sm" className="col-span-3 min-w-0 md:col-span-1">
          <FieldIcon>
            <SearchIcon />
          </FieldIcon>
          <TextField
            inputMode="search"
            aria-label={t("instance:management.search")}
            placeholder={t("instance:management.search")}
            value={q}
            onChange={(event) =>
              void setParams({ q: event.target.value, page: 1 })
            }
          />
        </Field>
        <Field size="sm">
          <FieldIcon>
            <ServerIcon />
          </FieldIcon>
          <Select
            value={node || "*"}
            onValueChange={(value) =>
              void setParams({ node: value === "*" ? "" : value, page: 1 })
            }
          >
            <SelectTrigger aria-label={t("instance:management.node")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="*">
                {t("instance:management.all_nodes")}
              </SelectItem>
              {nodes.map((name) => (
                <SelectItem key={name} value={name}>
                  <span className="truncate" title={name}>
                    {name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field size="sm">
          <FieldIcon>
            <ActivityIcon />
          </FieldIcon>
          <Select
            value={state ?? "*"}
            onValueChange={(value) =>
              void setParams({
                state: states.find((s) => s === value) ?? null,
                page: 1,
              })
            }
          >
            <SelectTrigger aria-label={t("instance:management.state")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="*">
                {t("instance:management.all_states")}
              </SelectItem>
              {states.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`instance:states.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Button
          size="sm"
          variant="outline"
          className="h-10 max-sm:w-10 max-sm:px-0"
          icon={<RefreshCwIcon />}
          loading={query.isFetching}
          aria-label={t("common:actions.refresh")}
          onClick={() => void query.refetch()}
        >
          <span className="hidden sm:inline">
            {t("common:actions.refresh")}
          </span>
        </Button>
      </div>
      {query.isError && (
        <p
          role="alert"
          className="flex items-center gap-2 text-sm text-warning"
        >
          <AlertCircleIcon className="size-4 shrink-0" />
          {query.data
            ? t("instance:query_error")
            : t("instance:management.load_error")}
        </p>
      )}
      <ScrollArea
        key={current}
        className="@container min-h-52 w-full min-w-0 flex-1 overflow-hidden rounded-lg border shadow-sm ring-1 ring-border/50"
      >
        <LoadingOverlay loading={query.isPending} />
        <Table
          aria-busy={query.isPending}
          className="table-fixed text-foreground"
          aria-label={t("instance:management._")}
        >
          {query.data && !filtered.length && (
            <TableCaption className="mt-0 px-4 py-16">
              {query.data.instances.length
                ? t("instance:management.no_matches")
                : t("instance:management.empty")}
            </TableCaption>
          )}
          <TableHeader className="sticky top-0 z-2 border-b bg-muted/80 backdrop-blur-sm [&_th]:bg-muted/95">
            <TableRow>
              <TableHead className="@max-2xl:px-2">
                {t("challenge:_")}
              </TableHead>
              <TableHead className="hidden w-1/5 @2xl:table-cell">
                {t("instance:management.owner")}
              </TableHead>
              <TableHead className="w-26 px-2 @2xl:w-32 @2xl:px-4">
                {t("instance:management.state")}
              </TableHead>
              <TableHead className="hidden w-1/5 @4xl:table-cell">
                {t("instance:management.node")}
              </TableHead>
              <TableHead className="hidden w-32 @lg:table-cell">
                {t("instance:management.remaining")}
              </TableHead>
              <TableHead className="w-24 text-center @2xl:w-26">
                {t("instance:management.actions")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!!filtered.length && (
              <InstanceRows
                instances={filtered.slice(
                  (current - 1) * pageSize,
                  current * pageSize
                )}
                onSelect={setSelection}
              />
            )}
          </TableBody>
        </Table>
      </ScrollArea>
      {query.data && (
        <footer className="flex flex-wrap items-center justify-between gap-3 text-muted-foreground text-sm">
          {t("instance:management.result_count", { count: filtered.length })}
          <Pagination
            size="sm"
            total={pages}
            value={current}
            onChange={(page) => void setParams({ page })}
            className="max-w-full overflow-auto"
          />
        </footer>
      )}
      {selection && (
        <InstanceDialog
          instance={selected}
          action={selection.action}
          onClose={() => setSelection(undefined)}
        />
      )}
    </div>
  );
}
