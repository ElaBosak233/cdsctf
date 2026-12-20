import { TrashIcon, UploadCloudIcon } from "lucide-react";
import { type ComponentProps, useId, useState } from "react";
import { type Accept, useDropzone } from "react-dropzone";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { cn } from "@/utils";

type AvatarFieldProps = Pick<
  ComponentProps<typeof Avatar>,
  "src" | "fallback" | "square" | "aspect" | "fit"
> & {
  label: string;
  pending?: boolean;
  disabled?: boolean;
  className?: string;
  avatarClassName?: string;
  deleteDescription?: string;
  accept?: Accept;
  reset?: { src: string; action: string; title: string; description: string };
  onUpload: (file: File) => Promise<void>;
  onDelete: () => Promise<void>;
};

export function AvatarField({
  label,
  src,
  fallback,
  square,
  aspect = "square",
  fit,
  className,
  avatarClassName,
  deleteDescription,
  pending,
  disabled,
  accept = {
    "image/png": [".png"],
    "image/jpeg": [".jpg", ".jpeg"],
    "image/webp": [".webp"],
  },
  reset,
  onUpload,
  onDelete,
}: AvatarFieldProps) {
  const { t } = useTranslation();
  const pickerId = useId();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const preview = src || reset?.src;
  const removeLabel = reset?.action ?? t("common:image.delete", { label });
  const pickLabel = preview
    ? t("common:image.replace", { label })
    : t("common:image.upload", { label });
  const { getRootProps, getInputProps, isDragActive, rootRef } = useDropzone({
    accept,
    multiple: false,
    noKeyboard: true, // The native picker button already handles Enter and Space.
    noPaste: true,
    disabled: disabled || pending || deleteOpen,
    onDropAccepted: ([file]) => onUpload(file),
    onDropRejected: () => toast.error(t("common:image.invalid")),
  });

  return (
    <div
      className={cn("flex w-38 max-w-full min-w-0 flex-col gap-2", className)}
    >
      <div className="flex min-h-9 items-center justify-between gap-1 pointer-coarse:min-h-11">
        <Label optional htmlFor={pickerId} className="min-w-0 leading-tight">
          {label}
          <wbr />
        </Label>
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          trigger={
            src ? (
              <Button
                variant="ghost"
                level="error"
                square
                size="sm"
                className="shrink-0 px-0 pointer-coarse:h-11"
                icon={<TrashIcon />}
                aria-label={removeLabel}
                disabled={disabled || pending}
              />
            ) : undefined
          }
          finalFocus={() => (src ? true : rootRef.current)}
          title={reset?.title ?? t("common:image.delete_title", { label })}
          icon={<TrashIcon />}
          level="error"
          confirmLabel={reset?.action ?? t("common:actions.delete")}
          disabled={!src || disabled || pending}
          onConfirm={async () => {
            await onDelete();
            setDeleteOpen(false);
          }}
        >
          {reset?.description ??
            deleteDescription ??
            t("common:image.delete_description")}
        </ConfirmDialog>
      </div>
      <input
        {...getInputProps({
          hidden: true,
          style: undefined,
          "aria-label": pickLabel,
        })}
      />
      <Avatar
        src={preview}
        fallback={fallback}
        square={square}
        aspect={aspect}
        fit={fit}
        className={cn(
          "h-auto w-30 self-center select-none border has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
          aspect === "video" ? "aspect-video" : "aspect-square",
          !preview && "border-dashed",
          avatarClassName
        )}
      >
        <Button
          {...getRootProps({ role: "button" })}
          id={pickerId}
          aria-label={pickLabel}
          className={cn(
            "absolute inset-0 size-full rounded-[inherit] p-0 transition-opacity focus-visible:opacity-100 disabled:opacity-100",
            preview || fallback
              ? "bg-card/85 hover:bg-card/85"
              : "text-muted-foreground",
            (preview || fallback) &&
              !isDragActive &&
              !pending &&
              "opacity-0 hover:opacity-100 disabled:opacity-0",
            isDragActive && "ring-2 ring-inset ring-ring"
          )}
          icon={<UploadCloudIcon />}
          disabled={disabled || deleteOpen}
          loading={pending}
        >
          {!pending &&
            t(preview ? "common:actions.replace" : "common:actions.upload")}
        </Button>
      </Avatar>
    </div>
  );
}
