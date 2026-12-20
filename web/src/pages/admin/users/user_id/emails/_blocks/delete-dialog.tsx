import { TrashIcon } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { toast } from "sonner";
import { deleteEmail } from "@/api/management/users/user_id/emails";
import { ConfirmDialog } from "@/components/ui/dialog";

interface DeleteEmailDialogProps {
  userId: number;
  email?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function DeleteEmailDialog(props: DeleteEmailDialogProps) {
  const { userId, email, open, onOpenChange, onSuccess } = props;
  const { t } = useTranslation();
  const deleteLabel = t("user:emails.actions.delete._");

  async function handleDelete() {
    if (!email) return;
    await deleteEmail({ user_id: userId, email });
    toast.success(t("user:emails.actions.delete.success", { email }));
    onSuccess();
    onOpenChange(false);
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={<TrashIcon />}
      level="error"
      title={deleteLabel}
      confirmLabel={deleteLabel}
      disabled={!email}
      onConfirm={handleDelete}
    >
      <p>
        <Trans
          i18nKey="user:emails.actions.delete.message"
          values={{ email }}
          components={{
            muted: (
              <span className="wrap-anywhere font-medium text-foreground" />
            ),
          }}
        />
      </p>
      <p className="mt-1">{t("user:emails.actions.delete.message_brief")}</p>
    </ConfirmDialog>
  );
}
