import {
  AlertCircleIcon,
  CloudSyncIcon,
  GlobeIcon,
  type LucideIcon,
  RefreshCwIcon,
  ShieldIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { NetworkPolicy } from "@/models/cluster";
import { cn } from "@/utils";

export function StatusBadge({
  children,
  icon: Icon,
  ok,
}: {
  children: string;
  icon?: LucideIcon;
  ok: boolean | null;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        ok === null && "text-muted-foreground",
        ok === true && "border-success/20 bg-success/10 text-success",
        ok === false && "border-warning/20 bg-warning/10 text-warning"
      )}
    >
      {Icon ? (
        <Icon aria-hidden="true" />
      ) : (
        <span className="size-1.5 rounded-full bg-current" />
      )}
      {children}
    </Badge>
  );
}

function Conflicts({ conflicts }: { conflicts: string[] }) {
  const { t } = useTranslation("cluster", { keyPrefix: "network" });
  const policies = conflicts.filter((item) => !item.startsWith("discovery:"));
  const missing = conflicts
    .filter((item) => item.startsWith("discovery:"))
    .map((item) => item.slice("discovery:".length));
  return (
    <Alert className="border-warning/30 bg-warning/5">
      <AlertCircleIcon className="text-warning" />
      <AlertDescription className="min-w-0 gap-2 wrap-anywhere">
        {policies.length > 0 && (
          <div>
            <p>{t("conflicts")}</p>
            <p className="font-mono text-foreground text-xs">
              {policies.join(", ")}
            </p>
          </div>
        )}
        {missing.length > 0 && (
          <div>
            <p>{t("discovery_help")}</p>
            <p className="text-foreground">
              {missing
                .map((code) => t(`discovery.${code}`, { defaultValue: code }))
                .join(" · ")}
            </p>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}

export function NetworkStatus({
  policy,
  pending,
  dirty,
  onSync,
}: {
  policy: NetworkPolicy;
  pending?: "save" | "sync";
  dirty: boolean;
  onSync: () => void;
}) {
  const { t } = useTranslation("cluster", { keyPrefix: "network" });
  const synced = policy.baseline_synced && policy.allowed_synced;
  const internetReady = policy.ipv4_ready || (policy.ipv6 && policy.ipv6_ready);
  return (
    <section className="space-y-4 border-b pb-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 font-medium">
            <CloudSyncIcon aria-hidden="true" className="size-4 shrink-0" />
            {t("sync")}
          </h2>
          <div className="flex flex-wrap gap-2">
            <StatusBadge icon={ShieldIcon} ok={policy.baseline_synced}>
              {t(
                policy.baseline_synced ? "baseline_synced" : "baseline_pending"
              )}
            </StatusBadge>
            <StatusBadge icon={GlobeIcon} ok={policy.allowed_synced}>
              {t(policy.allowed_synced ? "allowed_synced" : "allowed_pending")}
            </StatusBadge>
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          icon={<RefreshCwIcon />}
          disabled={!!pending || dirty}
          loading={pending === "sync"}
          onClick={onSync}
        >
          {t("resync")}
        </Button>
      </div>
      {policy.conflicts.length > 0 && (
        <Conflicts conflicts={policy.conflicts} />
      )}
      <div className="space-y-1.5 text-muted-foreground">
        <p>{t("sync_help")}</p>
        {dirty && <p>{t("dirty")}</p>}
        {synced && !internetReady && (
          <p className="text-warning">{t("egress_limited")}</p>
        )}
      </div>
    </section>
  );
}
