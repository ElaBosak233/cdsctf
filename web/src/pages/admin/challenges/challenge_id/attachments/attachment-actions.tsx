import { TrashIcon } from "lucide-react";
import { useContext, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { toast } from "sonner";
import { deleteChallengeAttachment } from "@/api/management/challenges/challenge_id/attachments/filename";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useSharedStore } from "@/storages/shared";
import { Context } from "../context";

export function AttachmentActions({ filename }: { filename: string }) {
  const { t } = useTranslation();

  const sharedStore = useSharedStore();
  const { challenge } = useContext(Context);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const deleteLabel = t("challenge:attachment.actions.delete._");
  const disabled = challenge?.id == null;

  async function handleDelete() {
    await deleteChallengeAttachment(challenge?.id, filename);
    toast.success(
      t("challenge:attachment.actions.delete.success", {
        filename,
      })
    );
    setDeleteDialogOpen(false);
    sharedStore.setRefresh();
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
          variant="ghost"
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
        i18nKey="challenge:attachment.actions.delete.message"
        values={{ filename }}
        components={{
          muted: <span className="wrap-anywhere font-medium text-foreground" />,
        }}
      />
    </ConfirmDialog>
  );
}
