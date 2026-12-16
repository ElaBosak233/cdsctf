import { useQueryClient } from "@tanstack/react-query";
import { TrashIcon } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { deleteAdminIdp } from "@/api/management/idps";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { IdpView } from "@/models/idp";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";

export function DeleteService({
  idp,
  disabled,
}: {
  idp: IdpView;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteAdminIdp(idp.id);
      setDeleteDialogOpen(false);
      toast.success(t("admin:idp.actions.delete.success", { name: idp.name }));
      client.removeQueries({ queryKey: ["admin", "idp", idp.id] });
      client.removeQueries({ queryKey: ["idp", idp.id] });
      void client.invalidateQueries({ queryKey: ["admin", "idps"] });
      void client.invalidateQueries({ queryKey: ["idps"] });
      navigate("/admin/auth", { replace: true });
    } catch (error) {
      await notifyApiError(error);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="sm"
              square
              level="error"
              icon={<TrashIcon />}
              aria-label={t("admin:idp.actions.delete._")}
              disabled={disabled || deleting}
              onClick={() => setDeleteDialogOpen(true)}
            />
          }
        />
        <TooltipContent>{t("admin:idp.actions.delete._")}</TooltipContent>
      </Tooltip>
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <Card
            className={cn([
              "flex",
              "w-full",
              "max-w-xl",
              "flex-col",
              "overflow-hidden",
              "rounded-elevated",
              "shadow-lg",
            ])}
          >
            <DialogHeader
              className="p-5 pb-0"
              icon={<TrashIcon />}
              level="error"
              title={t("admin:idp.actions.delete._")}
            />
            <DialogBody className="px-5 py-5">
              <p className="text-sm leading-relaxed text-muted-foreground">
                <Trans
                  i18nKey="admin:idp.actions.delete.message"
                  values={{ name: idp.name }}
                  components={{
                    muted: <span className="text-muted-foreground" />,
                  }}
                />
              </p>
            </DialogBody>
            <DialogFooter className="p-5 pt-0">
              <Button
                level="error"
                variant="solid"
                size="sm"
                loading={deleting}
                onClick={handleDelete}
              >
                {t("common:actions.confirm")}
              </Button>
            </DialogFooter>
          </Card>
        </DialogContent>
      </Dialog>
    </>
  );
}
