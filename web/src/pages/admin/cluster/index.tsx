import {
  AlertCircleIcon,
  FolderTreeIcon,
  LayoutDashboardIcon,
  ListIcon,
  NetworkIcon,
  RefreshCwIcon,
  RouteIcon,
  ServerIcon,
  ShipWheelIcon,
} from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useTranslation } from "react-i18next";
import { useClusterAccess, useClusterOverview } from "@/api/management/cluster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ClusterOverview } from "@/models/cluster";
import { useConfigStore } from "@/storages/config";
import { DetailItem } from "./_blocks/detail-item";
import { NodeDetails } from "./_blocks/node-details";
import { NodeTable, NodeTopology } from "./_blocks/nodes";
import { ClusterPageTitle } from "./_blocks/page-title";

const params = {
  node: parseAsString,
  view: parseAsStringLiteral(["topology", "list"] as const),
};

function Inventory({ cluster }: { cluster: ClusterOverview }) {
  const { t } = useTranslation("cluster", { keyPrefix: "overview" });
  const [{ node, view }, setParams] = useQueryStates(params);
  const { nodes, nodes_status, instances } = cluster;
  const fullInventory = nodes_status === "available";
  const activeView =
    view ?? (fullInventory && nodes.length <= 6 ? "topology" : "list");
  const selected =
    nodes.find((n) => n.name === node) ??
    nodes.find((n) => n.abnormal || n.ready === false) ??
    nodes.find((n) => n.active) ??
    nodes[0];

  const nodeProps = {
    nodes,
    selected,
    onSelect: (name: string) => void setParams({ node: name }),
  };

  return (
    <Tabs
      className="gap-5 lg:flex-1"
      value={activeView}
      onValueChange={(value) => {
        if (value === "topology" || value === "list")
          void setParams({ view: value });
      }}
    >
      {(!fullInventory || !instances) && (
        <Alert className="border-warning/30 bg-warning/5">
          <AlertCircleIcon className="text-warning" />
          <AlertDescription>
            {!fullInventory && (
              <p>
                {t(
                  nodes_status === "forbidden"
                    ? "forbidden"
                    : "nodes_unavailable"
                )}
              </p>
            )}
            {!instances && <p>{t("instances_unavailable")}</p>}
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-medium text-base">{t("nodes")}</h2>
          {fullInventory && nodes.length > 0 && (
            <span className="text-muted-foreground text-xs tabular-nums">
              {t("readiness", {
                ready: nodes.filter((n) => n.ready).length,
                total: nodes.length,
              })}
            </span>
          )}
          {!!instances?.unscheduled && (
            <span className="text-warning text-xs">
              {t("unscheduled", { count: instances.unscheduled })}
            </span>
          )}
        </div>
        {selected && (
          <TabsList aria-label={t("nodes")} activateOnFocus>
            <TabsTrigger value="topology">
              <NetworkIcon aria-hidden="true" />
              {t("topology")}
            </TabsTrigger>
            <TabsTrigger value="list">
              <ListIcon aria-hidden="true" />
              {t("list")}
            </TabsTrigger>
          </TabsList>
        )}
      </div>
      {selected ? (
        <>
          <TabsContent
            value="topology"
            className="flex-none lg:flex lg:min-h-40 lg:flex-1 lg:flex-col lg:justify-center"
          >
            <NodeTopology {...nodeProps} />
          </TabsContent>
          <TabsContent
            value="list"
            className="flex-none lg:flex lg:min-h-40 lg:flex-1 lg:flex-col"
          >
            <NodeTable {...nodeProps} />
          </TabsContent>
          <NodeDetails node={selected} />
        </>
      ) : (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-muted-foreground text-sm">
          <ServerIcon className="size-6" />
          {t(fullInventory ? "empty" : "no_data")}
        </div>
      )}
    </Tabs>
  );
}

export default function Index() {
  const { t } = useTranslation();
  const title = useConfigStore((state) => state.config?.meta?.title);
  const query = useClusterOverview();
  const cluster = query.data;
  const access = useClusterAccess();

  return (
    <div className="min-w-0 px-5 py-6 sm:px-8 lg:flex lg:min-h-(--app-content-height) lg:flex-col lg:px-12 lg:py-9">
      <title>{`${t("cluster:overview.title")} - ${title}`}</title>
      <section className="@container relative mx-auto flex min-h-64 w-full max-w-4xl flex-col gap-5 lg:flex-1">
        <header className="space-y-5 border-b pb-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <ClusterPageTitle
                icon={LayoutDashboardIcon}
                title={t("cluster:overview.title")}
              />
              {cluster && !query.isError && (
                <Badge
                  variant="outline"
                  className={
                    cluster.connected
                      ? "border-success/20 bg-success/10 text-success"
                      : "border-error/20 bg-error/10 text-error"
                  }
                >
                  <span className="size-1.5 rounded-full bg-current" />
                  {t(
                    cluster.connected
                      ? "cluster:overview.connected"
                      : "cluster:overview.disconnected"
                  )}
                </Badge>
              )}
            </div>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    icon={<RefreshCwIcon />}
                    square
                    size="sm"
                    aria-label={t("common:actions.refresh")}
                    onClick={() => {
                      void query.refetch();
                      void access.refetch();
                    }}
                    loading={query.isFetching || access.isFetching}
                  />
                }
              />
              <TooltipContent>{t("common:actions.refresh")}</TooltipContent>
            </Tooltip>
          </div>
          {cluster && (
            <dl className="grid grid-cols-2 gap-4 @lg:grid-cols-3 @max-lg:[&>:first-child]:col-span-full">
              <DetailItem
                icon={FolderTreeIcon}
                label={t("cluster:overview.namespace")}
              >
                {cluster.namespace}
              </DetailItem>
              <DetailItem
                icon={RouteIcon}
                label={t("cluster:overview.traffic")}
              >
                {access.data
                  ? t(`cluster:traffic.${access.data.traffic}`)
                  : "—"}
              </DetailItem>
              <DetailItem icon={ShipWheelIcon} label="Kubernetes">
                {cluster.version ?? "—"}
              </DetailItem>
            </dl>
          )}
        </header>
        <LoadingOverlay loading={query.isPending} />
        {query.isError && (
          <Alert>
            <AlertCircleIcon />
            <AlertDescription>
              {t(cluster ? "cluster:overview.stale" : "cluster:overview.error")}
            </AlertDescription>
          </Alert>
        )}
        {cluster && <Inventory cluster={cluster} />}
      </section>
    </div>
  );
}
