import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  GlobeIcon,
  InfoIcon,
  RefreshCwIcon,
  SaveIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  getNetworkPolicy,
  syncNetworkPolicy,
  updateNetworkPolicy,
} from "@/api/management/cluster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { NetworkPolicy, NetworkSettings } from "@/models/cluster";
import { useConfigStore } from "@/storages/config";
import { notifyApiError } from "@/utils/query";
import {
  ProtectedRanges,
  RangeEditor,
  rangeDraft,
} from "./_blocks/network-ranges";
import { NetworkStatus, StatusBadge } from "./_blocks/network-status";
import { ClusterPageTitle } from "./_blocks/page-title";

const queryKey = ["admin", "cluster", "network"] as const;
type Draft = Required<NetworkSettings> & {
  input: string;
  exceptionInput: string;
};

function sameRanges(left: string[], right: string[]) {
  return (
    left.length === right.length && left.every((item) => right.includes(item))
  );
}

function NetworkForm({
  policy,
  refreshing,
  onRefresh,
  stale,
}: {
  policy: NetworkPolicy;
  refreshing: boolean;
  onRefresh: () => void;
  stale: boolean;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [pending, setPending] = useState<"sync" | "save">();
  const [attempted, setAttempted] = useState(false);
  // Keep the revision the admin started editing, even if a poll sees a newer one.
  const [draft, setDraft] = useState<Draft>();
  const initial = {
    revision: policy.revision,
    ipv6: policy.ipv6,
    excluded_cidrs: policy.excluded_cidrs,
    builtin_exceptions: policy.builtin_exceptions ?? [],
    input: "",
    exceptionInput: "",
  };
  const values = draft ?? initial;
  const outdated = values.revision !== policy.revision;
  const disabled = !!pending || outdated;
  const custom = rangeDraft(values.excluded_cidrs, values.input);
  const exceptions = rangeDraft(
    values.builtin_exceptions,
    values.exceptionInput,
    true
  );
  const invalid = custom.invalid || exceptions.invalid;
  const changes = {
    added: custom.merged.filter(
      (range) => !initial.excluded_cidrs.includes(range)
    ),
    removed: initial.excluded_cidrs.filter(
      (range) => !custom.merged.includes(range)
    ),
    exceptions_added: exceptions.merged.filter(
      (range) => !initial.builtin_exceptions.includes(range)
    ),
    exceptions_removed: initial.builtin_exceptions.filter(
      (range) => !exceptions.merged.includes(range)
    ),
  };
  const widens =
    changes.removed.length > 0 ||
    changes.exceptions_added.length > 0 ||
    (values.ipv6 && !policy.ipv6);

  function change(next: Partial<Draft>) {
    const current = { ...values, ...next };
    const unchanged =
      !outdated &&
      !current.input &&
      !current.exceptionInput &&
      current.ipv6 === initial.ipv6 &&
      sameRanges(current.excluded_cidrs, initial.excluded_cidrs) &&
      sameRanges(current.builtin_exceptions, initial.builtin_exceptions);
    setDraft(unchanged ? undefined : current);
    setAttempted(false);
  }

  const editorProps = {
    disabled,
    attempted,
    onInvalid: () => setAttempted(true),
  };

  async function run(action: "save" | "sync") {
    if (disabled || (action === "save" && !draft)) return;
    if (action === "save" && invalid) {
      setAttempted(true);
      return;
    }
    setPending(action);
    try {
      const result =
        action === "save"
          ? await updateNetworkPolicy({
              revision: values.revision,
              ipv6: values.ipv6,
              excluded_cidrs: custom.merged,
              builtin_exceptions: exceptions.merged,
            })
          : await syncNetworkPolicy();
      // A poll may have started while the server was applying this change.
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, result);
      if (action === "save") {
        setDraft(undefined);
        setAttempted(false);
        toast.success(t("cluster:network.saved"));
      } else {
        toast.info(
          t(
            result.baseline_synced && result.allowed_synced
              ? "cluster:network.synced"
              : "cluster:network.sync_requested"
          )
        );
      }
    } catch (error) {
      await notifyApiError(error);
      void client.invalidateQueries({ queryKey });
    } finally {
      setPending(undefined);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <ClusterPageTitle
          icon={ShieldCheckIcon}
          title={t("cluster:network.title")}
        />
        <div className="flex items-center gap-2 text-muted-foreground text-xs">
          <span>
            {t("cluster:network.revision", { revision: policy.revision })}
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="sm"
                  square
                  disabled={!!pending || refreshing}
                  icon={<RefreshCwIcon />}
                  aria-label={t("common:actions.refresh")}
                  onClick={onRefresh}
                />
              }
            />
            <TooltipContent>{t("common:actions.refresh")}</TooltipContent>
          </Tooltip>
        </div>
      </header>
      {stale && (
        <Alert>
          <AlertCircleIcon />
          <AlertDescription>{t("cluster:overview.stale")}</AlertDescription>
        </Alert>
      )}
      <NetworkStatus
        policy={policy}
        pending={pending}
        dirty={!!draft}
        onSync={() => void run("sync")}
      />
      <form
        className="flex flex-1 flex-col gap-5 text-sm"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          void run("save");
        }}
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-medium">
              <ArrowUpRightIcon className="size-4" />
              {t("cluster:network.egress")}
            </h2>
            <div className="flex flex-wrap gap-2">
              <StatusBadge ok={policy.ipv4_ready}>
                {t(
                  policy.ipv4_ready
                    ? "cluster:network.ready"
                    : "cluster:network.unavailable",
                  { family: "IPv4" }
                )}
              </StatusBadge>
              <StatusBadge
                ok={values.ipv6 || policy.ipv6_ready ? policy.ipv6_ready : null}
              >
                {t(
                  policy.ipv6_ready
                    ? "cluster:network.ready"
                    : "cluster:network.unavailable",
                  { family: "IPv6" }
                )}
              </StatusBadge>
            </div>
          </div>
          <p className="text-muted-foreground">
            {t("cluster:network.egress_help")}
          </p>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="network-ipv6" className="flex items-center gap-2">
              <GlobeIcon className="size-4 shrink-0" />
              {t("cluster:network.ipv6")}
            </Label>
            <Switch
              id="network-ipv6"
              checked={values.ipv6}
              disabled={disabled}
              onCheckedChange={(ipv6) => change({ ipv6 })}
            />
          </div>
          {values.ipv6 && !policy.ipv6_ready && (
            <p role="status" className="text-warning">
              {t("cluster:network.ipv6_warning")}
            </p>
          )}
        </div>
        <ProtectedRanges
          {...editorProps}
          policy={policy}
          draft={exceptions}
          onChange={(builtin_exceptions, exceptionInput) =>
            change({ builtin_exceptions, exceptionInput })
          }
        />
        <RangeEditor
          {...editorProps}
          draft={custom}
          onChange={(excluded_cidrs, input) =>
            change({ excluded_cidrs, input })
          }
        />
        <footer className="mt-auto space-y-3 border-t pt-5">
          <div className="flex items-start gap-2 text-muted-foreground">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            <p>
              {policy.affected_instances == null
                ? t("cluster:network.impact_unknown")
                : t("cluster:network.impact", {
                    count: policy.affected_instances,
                  })}
            </p>
          </div>
          {draft && !outdated && !invalid && (
            <div className="space-y-1">
              {Object.entries(changes).map(
                ([key, ranges]) =>
                  ranges.length > 0 && (
                    <p key={key} className="wrap-anywhere">
                      {t(`cluster:network.${key}`)}{" "}
                      <code className="text-xs">{ranges.join(", ")}</code>
                    </p>
                  )
              )}
              {widens && (
                <p role="status" className="text-warning">
                  {t("cluster:network.widen")}
                </p>
              )}
            </div>
          )}
          {outdated && (
            <p role="alert" className="text-warning">
              {t("cluster:network.revision_conflict")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {draft && (
              <Button
                size="lg"
                variant="outline"
                disabled={!!pending}
                onClick={() => {
                  setDraft(undefined);
                  setAttempted(false);
                }}
              >
                {t("cluster:network.discard")}
              </Button>
            )}
            <Button
              type="submit"
              className="flex-1"
              size="lg"
              variant="solid"
              icon={<SaveIcon />}
              disabled={disabled || !draft}
              loading={pending === "save"}
            >
              {t("common:actions.save")}
            </Button>
          </div>
        </footer>
      </form>
    </div>
  );
}

export default function Network() {
  const { t } = useTranslation();
  const title = useConfigStore((state) => state.config?.meta?.title);
  const query = useQuery({
    queryKey,
    queryFn: getNetworkPolicy,
    staleTime: 2500,
    refetchInterval: ({ state: { data } }) => {
      if (data && (!data.baseline_synced || !data.allowed_synced))
        return 10_000;
      return 30_000;
    },
    retry: false,
    meta: { suppressErrorToast: true },
  });
  return (
    <div className="relative flex min-w-0 flex-1 flex-col px-5 py-6 sm:px-8 lg:px-12 lg:py-9">
      <title>{`${t("cluster:network.title")} - ${title}`}</title>
      <LoadingOverlay loading={query.isPending} />
      {query.data ? (
        <NetworkForm
          policy={query.data}
          stale={query.isError}
          refreshing={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      ) : (
        query.isError && (
          <div className="m-auto space-y-4 text-center">
            <p>{t("common:errors.default.title")}</p>
            <Button
              variant="outline"
              icon={<RefreshCwIcon />}
              onClick={() => void query.refetch()}
            >
              {t("common:actions.refresh")}
            </Button>
          </div>
        )
      )}
    </div>
  );
}
