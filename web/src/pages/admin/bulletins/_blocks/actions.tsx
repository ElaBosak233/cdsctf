import { useQueryClient } from "@tanstack/react-query";
import { HTTPError } from "ky";
import {
  EditIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  EyeClosedIcon,
  EyeIcon,
  LoaderCircleIcon,
  PinIcon,
  PinOffIcon,
  TrashIcon,
} from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { toast } from "sonner";
import { invalidateBulletins } from "@/api/management/bulletins";
import {
  deleteBulletin,
  updateBulletin,
} from "@/api/management/bulletins/bulletin_id";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { BulletinSummary } from "@/models/bulletin";
import { notifyApiError } from "@/utils/query";

type BulletinActionsProps = {
  bulletin: BulletinSummary;
  onStatusChange: (next: { published: boolean; pinned: boolean }) => void;
};

export function BulletinActions({
  bulletin,
  onStatusChange,
}: BulletinActionsProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [pending, startTransition] = useTransition();
  // Keep the exact revision selected for deletion across background refetches.
  const [deleting, setDeleting] = useState<BulletinSummary>();
  const publishAction = bulletin.published ? "withdraw" : "publish";
  const pinAction = bulletin.pinned_at ? "unpin" : "pin";

  async function handleError(error: unknown) {
    if (
      error instanceof HTTPError &&
      [404, 409].includes(error.response.status)
    ) {
      setDeleting(undefined);
      await invalidateBulletins(client);
    }
    await notifyApiError(error);
  }

  function toggle(field: "published" | "pinned") {
    if (pending) return;
    const published =
      field === "published" ? !bulletin.published : bulletin.published;
    const pinned =
      published &&
      (field === "pinned" ? !bulletin.pinned_at : !!bulletin.pinned_at);
    const action = field === "published" ? publishAction : pinAction;
    startTransition(async () => {
      onStatusChange({ published, pinned });
      try {
        await updateBulletin(bulletin.id, {
          updated_at: bulletin.updated_at,
          ...(field === "published" ? { published } : { pinned }),
        });
        toast.success(t(`bulletin:list.success.${action}`));
        await invalidateBulletins(client);
      } catch (error) {
        await handleError(error);
      }
    });
  }

  async function remove() {
    if (!deleting) return;
    try {
      await deleteBulletin(deleting);
      setDeleting(undefined);
      toast.success(t("bulletin:list.success.delete"));
      await invalidateBulletins(client);
    } catch (error) {
      await handleError(error);
    }
  }

  return (
    <div className="flex items-center justify-center gap-2 [&>*]:shrink-0">
      <Button
        square
        variant="ghost"
        size="sm"
        icon={<EditIcon />}
        aria-label={t("bulletin:list.edit_label", { id: bulletin.id })}
        render={<Link to={`/admin/bulletins/${bulletin.id}`} />}
      />
      <DropdownMenu
        onOpenChange={(open, details) => {
          if (open && pending) details.cancel();
        }}
      >
        <DropdownMenuTrigger
          aria-disabled={pending}
          render={
            <Button
              ref={menuButton}
              square
              variant="ghost"
              size="sm"
              icon={
                pending ? (
                  <LoaderCircleIcon className="animate-spin" />
                ) : (
                  <EllipsisIcon />
                )
              }
              aria-label={t("bulletin:list.more_label", { id: bulletin.id })}
            />
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => toggle("published")}>
            {bulletin.published ? <EyeClosedIcon /> : <EyeIcon />}
            {t(`bulletin:list.${publishAction}`)}
          </DropdownMenuItem>
          {bulletin.published && (
            <>
              <DropdownMenuItem onClick={() => toggle("pinned")}>
                {bulletin.pinned_at ? <PinOffIcon /> : <PinIcon />}
                {t(`bulletin:list.${pinAction}`)}
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link to={`/bulletins/${bulletin.id}`} />}
              >
                <ExternalLinkIcon />
                {t("bulletin:list.view")}
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem
            className="text-error"
            onClick={() => setDeleting(bulletin)}
          >
            <TrashIcon />
            {t("common:actions.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {deleting && (
        <ConfirmDialog
          open
          finalFocus={menuButton}
          onOpenChange={(open) => {
            if (!open) setDeleting(undefined);
          }}
          level="error"
          title={t("bulletin:list.delete_title")}
          icon={<TrashIcon />}
          confirmLabel={t("common:actions.delete")}
          onConfirm={remove}
        >
          {t("bulletin:list.delete_body", { title: deleting.title })}
        </ConfirmDialog>
      )}
    </div>
  );
}
