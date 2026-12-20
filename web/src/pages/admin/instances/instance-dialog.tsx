import { useQueryClient } from "@tanstack/react-query";
import {
  ActivityIcon,
  BoxIcon,
  CalendarClockIcon,
  ClipboardCheckIcon,
  ClipboardIcon,
  ContainerIcon,
  HourglassIcon,
  InfoIcon,
  RefreshCwIcon,
  RouteIcon,
  ServerIcon,
  SquareIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  type AdminInstance,
  stopAdminInstance,
} from "@/api/management/instances";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
} from "@/components/ui/dialog";
import { useClipboard } from "@/hooks/use-clipboard";
import { parseTimestamp } from "@/utils/time";
import { DetailItem } from "../cluster/_blocks/detail-item";
import { InstanceSummary } from "./instance-labels";

export type Selection = { id: string; action: "details" | "stop" };

function Address({ address }: { address: string }) {
  const { t } = useTranslation();
  const { isCopied, copyToClipboard } = useClipboard();
  return (
    <Button
      size="sm"
      className="h-auto min-h-9 min-w-0 justify-end whitespace-normal px-2 text-left font-mono text-xs"
      aria-label={`${t("common:tooltip.copy")} ${address}`}
      title={t("common:tooltip.copy")}
      icon={isCopied ? <ClipboardCheckIcon /> : <ClipboardIcon />}
      onClick={() => void copyToClipboard(address)}
    >
      <span className="break-all">{address}</span>
    </Button>
  );
}

function Access({ instance }: { instance: AdminInstance }) {
  const { t } = useTranslation();
  const tcp = instance.ports?.filter((port) => port.protocol === "TCP");
  return (
    <section className="space-y-2 border-t pt-4 pl-5">
      <h3 className="-ml-5 flex items-center gap-1.5 font-medium">
        <RouteIcon className="size-3.5" aria-hidden="true" />
        {t("instance:management.access")}
      </h3>
      {!instance.ready || instance.state === "stopping" ? (
        <p className="text-muted-foreground">
          {t("instance:management.not_ready")}
        </p>
      ) : instance.nats?.length ? (
        instance.nats.map((nat) => (
          <div
            key={`${nat.protocol}:${nat.node_port}`}
            className="flex items-center justify-between gap-2"
          >
            <span className="shrink-0 font-mono text-xs">
              {nat.protocol} / {nat.port}
            </span>
            {instance.public_entry ? (
              <Address address={`${instance.public_entry}:${nat.node_port}`} />
            ) : (
              <span className="text-muted-foreground">
                {t("instance:management.no_entry")}
              </span>
            )}
          </div>
        ))
      ) : tcp?.length ? (
        <p className="break-words font-mono text-xs">
          {t("cluster:traffic.proxy")} · TCP /{" "}
          {tcp.map((p) => p.port).join(", ")}
        </p>
      ) : (
        <p className="text-muted-foreground">
          {t("instance:management.no_ports")}
        </p>
      )}
    </section>
  );
}

function Details({ instance }: { instance: AdminInstance }) {
  const { t, i18n } = useTranslation();
  const format = (timestamp: AdminInstance["expires_at"]) =>
    parseTimestamp(timestamp)?.toLocaleString(i18n.language) ?? "—";
  const fields = [
    [
      ActivityIcon,
      t("instance:management.state"),
      t(`instance:states.${instance.state}`),
    ],
    [
      ContainerIcon,
      t("instance:management.ready"),
      `${instance.ready_containers} / ${instance.total_containers}`,
    ],
    [ServerIcon, t("instance:management.node"), instance.node_name || "—"],
    [
      CalendarClockIcon,
      t("instance:management.created"),
      format(instance.created_at),
    ],
    [
      HourglassIcon,
      t("instance:management.expires"),
      format(instance.expires_at),
    ],
    [
      RefreshCwIcon,
      t("instance:management.renewals"),
      `${instance.renewal_count ?? "—"} / ${instance.renewal_limit}`,
    ],
  ] as const;
  return (
    <>
      <dl className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-2">
        {fields.map(([Icon, label, value]) => (
          <DetailItem key={label} icon={Icon} label={label}>
            {value}
          </DetailItem>
        ))}
      </dl>
      <p className="flex items-start gap-1.5 text-muted-foreground">
        <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {t(`instance:reasons.${instance.reason_code}`)}
      </p>
      <Access instance={instance} />
    </>
  );
}

export function InstanceDialog({
  instance,
  action,
  onClose,
}: {
  instance?: AdminInstance;
  action: Selection["action"];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const canStop = instance?.can_stop && instance.state !== "stopping";

  async function confirmStop() {
    if (!canStop) return;
    const queryKey = ["admin", "instances"];
    try {
      const { state } = await stopAdminInstance(instance.id);
      client.setQueryData<{ instances: AdminInstance[] }>(
        queryKey,
        (previous) =>
          previous && {
            instances: previous.instances.map((item) =>
              item.id === instance.id
                ? {
                    ...item,
                    state,
                    reason_code: state,
                    can_stop: false,
                    ready: false,
                  }
                : item
            ),
          }
      );
      void client.invalidateQueries({ queryKey: ["admin", "cluster"] });
      toast.info(t("instance:actions.stop.sent"));
      onClose();
    } finally {
      void client.invalidateQueries({ queryKey });
    }
  }

  if (action === "stop") {
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        icon={<SquareIcon />}
        level="error"
        title={t("instance:management.confirm_stop")}
        confirmLabel={t("instance:actions.stop._")}
        disabled={!canStop}
        onConfirm={confirmStop}
      >
        {instance ? (
          <div className="space-y-4">
            <p className="break-all font-mono text-xs text-muted-foreground">
              {instance.id}
            </p>
            <InstanceSummary instance={instance} />
            <p>
              {t(
                canStop
                  ? "instance:management.stop_warning"
                  : "instance:reasons.stopping"
              )}
            </p>
          </div>
        ) : (
          <p>{t("instance:errors.instance_not_found")}</p>
        )}
      </ConfirmDialog>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <Card className="flex min-w-0 flex-col gap-5 overflow-hidden rounded-elevated p-5 shadow-lg">
          <DialogHeader
            title={t("instance:management.details")}
            icon={<BoxIcon />}
            description={instance?.id}
            descriptionClassName="break-all font-mono text-xs"
          />
          <DialogBody className="gap-4 text-sm">
            {instance ? (
              <>
                <InstanceSummary instance={instance} />
                <Details instance={instance} />
              </>
            ) : (
              <p>{t("instance:errors.instance_not_found")}</p>
            )}
          </DialogBody>
        </Card>
      </DialogContent>
    </Dialog>
  );
}
