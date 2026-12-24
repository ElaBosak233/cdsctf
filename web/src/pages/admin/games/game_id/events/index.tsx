import { useQuery } from "@tanstack/react-query";
import {
  ClipboardIcon,
  KeyRoundIcon,
  PowerIcon,
  RadioIcon,
  RefreshCwIcon,
  RotateCwIcon,
} from "lucide-react";
import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  getGameEventStatus,
  issueGameEventToken,
  revokeGameEventToken,
} from "@/api/management/games/game_id/events";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Field, FieldIcon } from "@/components/ui/field";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { TextField } from "@/components/ui/text-field";
import { useSharedRefresh } from "@/hooks/use-refresh";
import { copyToClipboard } from "@/utils/clipboard";
import { Context } from "../context";
import { Connections } from "./_blocks/connections";
import { Endpoint } from "./_blocks/endpoint";

export default function Index() {
  const { game } = useContext(Context);
  const { t } = useTranslation();
  const [issueOpen, setIssueOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  // Keep the one-time secret out of query and mutation caches.
  const [token, setToken] = useState<string>();
  const { data, refetch, isError, isFetching } = useQuery({
    queryKey: ["admin", "game-events", game?.id],
    queryFn: () => getGameEventStatus(game!.id),
    enabled: game != null,
    refetchInterval: 15_000,
    meta: { suppressErrorToast: true },
  });
  useSharedRefresh(refetch, game != null);

  async function issue() {
    if (!game) return;
    const response = await issueGameEventToken(game.id);
    setIssueOpen(false);
    setToken(response.token);
    void refetch();
  }

  async function disable() {
    if (!game) return;
    await revokeGameEventToken(game.id);
    setDisableOpen(false);
    toast.success(t("game:events.disabled"));
    void refetch();
  }

  async function copySecret() {
    if (!token) return;
    if (await copyToClipboard(token)) {
      toast.success(t("game:events.copied"));
    } else {
      toast.error(t("game:events.copy_error"));
    }
  }

  if (!game || !data) {
    return (
      <div className="relative flex min-h-48 flex-1">
        {isError ? (
          <div className="m-auto space-y-4 text-center">
            <p>{t("game:events.load_error")}</p>
            <Button
              icon={<RefreshCwIcon />}
              variant="outline"
              loading={isFetching}
              onClick={() => void refetch()}
            >
              {t("common:actions.refresh")}
            </Button>
          </div>
        ) : (
          <LoadingOverlay loading />
        )}
      </div>
    );
  }

  const action = data.configured ? "rotate" : "enable";

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={<RadioIcon />}>{t("game:edit.events")}</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <ConfirmDialog
            open={issueOpen}
            onOpenChange={setIssueOpen}
            onConfirm={issue}
            trigger={
              <Button
                icon={data.configured ? <RotateCwIcon /> : <KeyRoundIcon />}
                variant={data.configured ? "outline" : "solid"}
              >
                {t(`game:events.${action}._`)}
              </Button>
            }
            title={t(`game:events.${action}._`)}
            icon={<KeyRoundIcon />}
            level="warning"
            confirmLabel={t(`game:events.${action}._`)}
          >
            {t(`game:events.${action}.confirm`, { title: game.title })}
          </ConfirmDialog>
          {data.configured && (
            <ConfirmDialog
              open={disableOpen}
              onOpenChange={setDisableOpen}
              onConfirm={disable}
              trigger={
                <Button icon={<PowerIcon />} level="error" variant="tonal">
                  {t("game:events.disable._")}
                </Button>
              }
              title={t("game:events.disable._")}
              icon={<PowerIcon />}
              level="error"
              confirmLabel={t("game:events.disable._")}
            >
              {t("game:events.disable.confirm", { title: game.title })}
            </ConfirmDialog>
          )}
        </div>
      </div>

      <Dialog
        open={token != null}
        disablePointerDismissal
        onOpenChange={(open) => {
          if (!open) setToken(undefined);
        }}
      >
        <DialogContent>
          <Card className="flex min-h-0 flex-col gap-5 overflow-hidden rounded-elevated p-5 shadow-lg">
            <DialogHeader
              icon={<KeyRoundIcon />}
              title={t("game:events.token.title")}
              description={t("game:events.token.description")}
              level="success"
            />
            <DialogBody>
              <div className="flex min-w-0 items-stretch gap-2">
                <Field size="sm" className="min-w-0 flex-1">
                  <FieldIcon>
                    <KeyRoundIcon />
                  </FieldIcon>
                  <TextField
                    aria-label={t("game:events.token.title")}
                    value={token}
                    readOnly
                    onFocus={(event) => event.target.select()}
                  />
                </Field>
                <Button
                  icon={<ClipboardIcon />}
                  variant="tonal"
                  onClick={copySecret}
                >
                  {t("game:events.token.copy")}
                </Button>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="solid" onClick={() => setToken(undefined)}>
                {t("game:events.token.acknowledge")}
              </Button>
            </DialogFooter>
          </Card>
        </DialogContent>
      </Dialog>

      <Endpoint gameId={game.id} />
      <Separator />
      <Connections connections={isError ? null : data.connections} />
    </div>
  );
}
