import {
  BoxesIcon,
  ContainerIcon,
  CpuIcon,
  MemoryStickIcon,
  MicrochipIcon,
  MonitorIcon,
  ShipWheelIcon,
  TriangleAlertIcon,
} from "lucide-react";
import prettyBytes from "pretty-bytes";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ClusterNode } from "@/models/cluster";
import { hasPermission, MANAGEMENT_CHALLENGE_PERMISSION } from "@/models/user";
import { useAuthStore } from "@/storages/auth";
import { cn } from "@/utils";
import { DetailItem } from "./detail-item";

export function isController(node: ClusterNode) {
  return node.roles.some(
    (role) => role === "control-plane" || role === "master"
  );
}

export function NodeRoles({ node }: { node: ClusterNode }) {
  const { t } = useTranslation("cluster", { keyPrefix: "overview" });
  const labels = node.roles.map((role) => {
    if (role === "control-plane" || role === "master")
      return t("control_plane");
    if (role === "worker") return t("worker");
    return role;
  });
  return [...new Set(labels)].join(" · ") || t("unlabeled");
}

export function NodeStatus({ ready }: { ready: ClusterNode["ready"] }) {
  const { t } = useTranslation("cluster", { keyPrefix: "overview" });
  return (
    <Badge
      variant="outline"
      className={cn(
        ready === null && "text-muted-foreground",
        ready === true && "border-success/20 bg-success/10 text-success",
        ready === false && "border-error/20 bg-error/10 text-error"
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {ready === null ? t("unknown") : ready ? t("ready") : t("not_ready")}
    </Badge>
  );
}

export function InstanceCount({ node }: { node: ClusterNode }) {
  const { t } = useTranslation("cluster", { keyPrefix: "overview" });
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs tabular-nums">
      {node.active === null ? "—" : t("active", { count: node.active })}
      {!!node.abnormal && (
        <span className="inline-flex items-center gap-1 text-warning">
          <TriangleAlertIcon className="size-3.5" />
          {t("abnormal", { count: node.abnormal })}
        </span>
      )}
    </span>
  );
}

// Kubernetes normally reports memory in Ki and CPU as cores or millicores.
// Keep other Quantity formats intact instead of guessing the units.
function formatMemory(value: string | null) {
  const match = value?.match(/^(\d+)(Ki|Mi|Gi)?$/);
  if (!match) return value;
  const unit = ["Ki", "Mi", "Gi"].indexOf(match[2]) + 1;
  return prettyBytes(Number(match[1]) * 1024 ** unit, { binary: true });
}

export function NodeDetails({ node }: { node: ClusterNode }) {
  const { t } = useTranslation("cluster", { keyPrefix: "overview" });
  const canInspect = useAuthStore((state) =>
    hasPermission(state.user?.permissions, MANAGEMENT_CHALLENGE_PERMISSION)
  );
  const cpu = node.allocatable_cpu;
  const details = [
    [MonitorIcon, t("os"), node.os_image],
    [MicrochipIcon, t("architecture"), node.architecture],
    [ContainerIcon, t("runtime"), node.container_runtime],
    [
      CpuIcon,
      t("cpu"),
      cpu?.match(/^\d+m$/) ? Number(cpu.slice(0, -1)) / 1000 : cpu,
    ],
    [MemoryStickIcon, t("memory"), formatMemory(node.allocatable_memory)],
    [ShipWheelIcon, "Kubelet", node.kubelet_version],
  ] as const;

  return (
    <section aria-live="polite" className="space-y-5 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="wrap-anywhere font-mono font-semibold text-sm">
            {node.name}
          </h3>
          <NodeStatus ready={node.ready} />
          <span className="wrap-anywhere text-muted-foreground text-xs">
            <NodeRoles node={node} />
          </span>
        </div>
        {canInspect && node.active !== 0 && (
          <Button
            variant="outline"
            size="sm"
            icon={<BoxesIcon />}
            render={
              <Link
                to={`/admin/cluster/instances?node=${encodeURIComponent(node.name)}`}
              />
            }
          >
            {t("view_instances")}
            {node.active !== null && (
              <span className="tabular-nums">({node.active})</span>
            )}
          </Button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-4 @min-[30rem]:grid-cols-3">
        {details.map(([Icon, label, value]) => (
          <DetailItem key={label} icon={Icon} label={label}>
            {value ?? "—"}
          </DetailItem>
        ))}
      </dl>
    </section>
  );
}
