import { useQueryClient } from "@tanstack/react-query";
import { TrashIcon } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { deleteAdminIdp } from "@/api/management/idps";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import type { IdpView } from "@/models/idp";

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
  const deleteLabel = t("admin:idp.actions.delete._");

  async function handleDelete() {
    await deleteAdminIdp(idp.id);
    setDeleteDialogOpen(false);
    toast.success(t("admin:idp.actions.delete.success", { name: idp.name }));
    client.removeQueries({ queryKey: ["admin", "idp", idp.id] });
    client.removeQueries({ queryKey: ["idp", idp.id] });
    void client.invalidateQueries({ queryKey: ["admin", "idps"] });
    void client.invalidateQueries({ queryKey: ["idps"] });
    navigate("/admin/auth", { replace: true });
  }

  return (
    <ConfirmDialog
      open={deleteDialogOpen}
      onOpenChange={setDeleteDialogOpen}
      trigger={
        <Button
          size="sm"
          square
          level="error"
          icon={<TrashIcon />}
          aria-label={deleteLabel}
          disabled={disabled}
        />
      }
      icon={<TrashIcon />}
      level="error"
      title={deleteLabel}
      confirmLabel={deleteLabel}
      disabled={disabled}
      onConfirm={handleDelete}
    >
      <Trans
        i18nKey="admin:idp.actions.delete.message"
        values={{ name: idp.name }}
        components={{
          muted: <span className="wrap-anywhere font-medium text-foreground" />,
        }}
      />
    </ConfirmDialog>
  );
}
