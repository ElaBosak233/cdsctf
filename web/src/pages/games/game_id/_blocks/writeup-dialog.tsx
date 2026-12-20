import {
  CheckCircleIcon,
  DownloadIcon,
  FilePenIcon,
  FileTextIcon,
  TrashIcon,
  UploadCloudIcon,
} from "lucide-react";
import prettyBytes from "pretty-bytes";
import { useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFormFields,
  DialogFormFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import type { PlayerTeamView } from "@/models/team";
import { useGameStore } from "@/storages/game";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError } from "@/utils/query";

const maxWriteupSize = 50 * 1024 * 1024;
const sizeLimit = prettyBytes(maxWriteupSize, { binary: true });

type WriteupDialogProps = {
  team: PlayerTeamView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function WriteupDialog({
  team,
  open,
  onOpenChange,
}: WriteupDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <WriteupForm
          key={team.id}
          team={team}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function WriteupForm({
  team,
  onClose,
}: {
  team: PlayerTeamView;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const url = `/api/games/${team.game_id}/teams/us/writeup`;
  const {
    getRootProps,
    getInputProps,
    acceptedFiles,
    fileRejections,
    isDragActive,
    isProcessing,
    clearFiles,
    rootRef,
  } = useDropzone({
    multiple: false,
    noKeyboard: true,
    noPaste: true,
    disabled: pending,
    accept: { "application/pdf": [".pdf"] },
    minSize: 1,
    maxSize: maxWriteupSize,
  });
  const file = acceptedFiles[0];

  async function submit() {
    if (!file || submitting.current || isProcessing) return;
    submitting.current = true;
    setPending(true);
    const id = `writeup-upload-${team.id}`;
    const progress = (percent: number) =>
      toast.loading(
        t("team:write_up.actions.upload.progress", {
          percent: Math.round(percent).toString(),
        }),
        { id, description: undefined }
      );

    progress(0);
    try {
      const result = await uploadFile<{ team: PlayerTeamView }>(
        url,
        [file],
        ({ percent }) => progress(percent)
      );
      const { selfTeam, setSelfTeam } = useGameStore.getState();
      if (selfTeam?.id === team.id && selfTeam.game_id === team.game_id) {
        setSelfTeam(result.team);
        useSharedStore.getState().setRefresh();
      }
      toast.success(t("team:write_up.actions.upload.success"), { id });
      onClose();
    } catch (error) {
      await notifyApiError(error, {
        id,
        title: t("team:write_up.actions.upload.error"),
      });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <Card className="flex min-h-0 min-w-0 flex-col gap-5 overflow-hidden rounded-elevated p-5 shadow-lg">
      <DialogHeader title={t("common:writeup")} icon={<FilePenIcon />} />
      <form
        className="flex min-h-0 flex-1 flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <DialogFormFields className="gap-3">
          {team.has_writeup && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm">
                <CheckCircleIcon className="size-4 shrink-0 text-success" />
                {t("team:write_up.actions.submit.done")}
              </span>
              <Button
                size="sm"
                variant="tonal"
                icon={<DownloadIcon />}
                render={<a href={url} download />}
              >
                {t("team:write_up.actions.download._")}
              </Button>
            </div>
          )}
          <input {...getInputProps({ hidden: true, style: undefined })} />
          <Button
            {...getRootProps({ role: "button" })}
            variant="outline"
            className={cn(
              "h-auto min-h-32 w-full flex-col gap-2 whitespace-normal border-dashed border-border bg-input/50 px-4 py-5 text-center",
              isDragActive && "border-primary bg-primary/10",
              fileRejections.length > 0 && "border-error"
            )}
            disabled={pending}
          >
            <UploadCloudIcon className="size-5! text-muted-foreground" />
            {t("team:write_up.actions.upload.choose")}
            <span className="text-balance text-xs font-normal text-muted-foreground">
              {t("team:write_up.actions.upload.hint", { sizeLimit })}
            </span>
          </Button>
          {fileRejections.length > 0 && (
            <p role="alert" className="text-sm text-error">
              {t("team:write_up.actions.upload.invalid", { sizeLimit })}
            </p>
          )}
          {file && (
            <div className="flex min-w-0 items-center gap-3 rounded-lg bg-muted px-3 py-2">
              <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1 text-sm" aria-live="polite">
                <p className="wrap-anywhere">{file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {prettyBytes(file.size, { binary: true })}
                </p>
              </div>
              <Button
                size="sm"
                square
                level="error"
                icon={<TrashIcon />}
                className="shrink-0 px-0"
                aria-label={t("team:write_up.actions.upload.remove")}
                disabled={pending}
                onClick={() => {
                  clearFiles();
                  rootRef.current?.focus();
                }}
              />
            </div>
          )}
        </DialogFormFields>
        <DialogFormFooter dirty={!!file} pending={pending}>
          <Button
            type="submit"
            variant="solid"
            icon={<UploadCloudIcon />}
            disabled={!file || isProcessing}
            loading={pending}
          >
            {t(
              team.has_writeup
                ? "team:write_up.actions.upload.replace"
                : "team:write_up.actions.upload._"
            )}
          </Button>
        </DialogFormFooter>
      </form>
    </Card>
  );
}
