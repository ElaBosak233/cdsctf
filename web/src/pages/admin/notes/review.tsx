import { useQueryClient } from "@tanstack/react-query";
import { HTTPError } from "ky";
import {
  EllipsisIcon,
  EyeIcon,
  GlobeIcon,
  LockKeyholeIcon,
  NotebookTextIcon,
  TrashIcon,
} from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { deleteAdminNote, makeNotePrivate } from "@/api/management/notes";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MarkdownRender } from "@/components/ui/markdown-render";
import { Separator } from "@/components/ui/separator";
import { Typography } from "@/components/ui/typography";
import type { NoteView } from "@/models/note";
import { parseTimestamp } from "@/utils/time";

export function NoteVisibility({ note }: { note: NoteView }) {
  const { t } = useTranslation();
  return note.public ? (
    <Badge variant="tonal" className="bg-success/10 text-success">
      <GlobeIcon />
      {t("common:note_editor.public")}
    </Badge>
  ) : (
    <Badge variant="tonal">
      <LockKeyholeIcon />
      {t("common:note_editor.private")}
    </Badge>
  );
}

function ReviewContent({
  note,
  descriptionId,
}: {
  note: NoteView;
  descriptionId: string;
}) {
  const { t, i18n } = useTranslation();
  const author = note.user_name || `#${note.user_id}`;
  const challenge = note.challenge_title || `#${note.challenge_id}`;

  return (
    <Card className="flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto rounded-elevated p-5 shadow-lg [@media(max-height:26rem)]:gap-2 [@media(max-height:26rem)]:p-3">
      <DialogHeader
        icon={<NotebookTextIcon />}
        title={challenge}
        titleClassName="line-clamp-2 wrap-anywhere"
      />
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-2 max-sm:flex-1 max-sm:basis-40 sm:max-w-72 sm:gap-3.5">
          <Avatar
            className="text-sm"
            src={
              note.user_avatar_hash &&
              `/api/media?hash=${note.user_avatar_hash}`
            }
            fallback={author.charAt(0)}
            aria-hidden
          />
          <div className="min-w-0">
            <p
              id={descriptionId}
              className="flex items-baseline gap-1.5 text-sm"
            >
              <span className="truncate font-medium">{author}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                · {t("admin:notes.number", { id: note.id })}
              </span>
            </p>
            <time
              dateTime={note.updated_at}
              className="block font-mono text-xs text-muted-foreground"
            >
              <span className="sr-only">{t("challenge:updated_at")} </span>
              {parseTimestamp(note.updated_at)?.toLocaleString(i18n.language, {
                dateStyle: "short",
                timeStyle: "short",
                hour12: false,
              })}
            </time>
          </div>
        </div>
        <NoteVisibility note={note} />
      </div>
      <Separator />
      <DialogBody className="min-h-24 min-w-0">
        {!note.content.trim() ? (
          <p className="text-sm text-muted-foreground">
            {t("challenge:notes_panel.no_content")}
          </p>
        ) : (
          <Typography className="min-w-0 wrap-anywhere">
            <MarkdownRender
              src={note.content}
              skipHtml
              allowElement={(node) =>
                node.tagName !== "img" ||
                /^\/api\/media\?hash=[\w-]+$/.test(String(node.properties.src))
              }
            />
          </Typography>
        )}
      </DialogBody>
    </Card>
  );
}

type Action = {
  type: "review" | "private" | "delete";
  note: NoteView;
};

export function NoteActions({ note }: { note: NoteView }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const menuButton = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  // Keep the selected revision even if the list updates behind the dialog.
  const [action, setAction] = useState<Action>();
  const deleting = action?.type === "delete";

  function finish(current: NoteView) {
    setAction(undefined);
    void client.invalidateQueries({ queryKey: ["admin", "notes"] });
    void client.invalidateQueries({
      queryKey: ["public_notes", current.challenge_id],
    });
    void client.invalidateQueries({
      queryKey: ["my_note", current.user_id, current.challenge_id],
    });
  }

  async function confirm() {
    if (!action || action.type === "review") return;
    try {
      if (deleting) await deleteAdminNote(action.note);
      else await makeNotePrivate(action.note);
    } catch (error) {
      if (
        error instanceof HTTPError &&
        [404, 409].includes(error.response.status)
      ) {
        finish(action.note);
      }
      throw error;
    }
    finish(action.note);
    toast.success(t(deleting ? "admin:notes.deleted" : "admin:notes.hidden"));
  }

  return (
    <div className="flex items-center justify-center gap-2 [&>*]:shrink-0">
      <Dialog
        open={action?.type === "review"}
        onOpenChange={(open) =>
          setAction(open ? { type: "review", note } : undefined)
        }
      >
        <DialogTrigger
          render={
            <Button
              square
              variant="ghost"
              size="sm"
              icon={<EyeIcon />}
              aria-label={t("admin:notes.review_label", { id: note.id })}
            />
          }
        />
        <DialogContent
          size="wide"
          className="max-w-3xl"
          aria-describedby={descriptionId}
        >
          <ReviewContent
            note={action?.note ?? note}
            descriptionId={descriptionId}
          />
        </DialogContent>
      </Dialog>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              ref={menuButton}
              square
              variant="ghost"
              size="sm"
              icon={<EllipsisIcon />}
              aria-label={t("admin:notes.more_label", { id: note.id })}
            />
          }
        />
        <DropdownMenuContent align="end">
          {note.public && (
            <DropdownMenuItem
              onClick={() => setAction({ type: "private", note })}
            >
              <LockKeyholeIcon />
              {t("admin:notes.hide")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="text-error"
            onClick={() => setAction({ type: "delete", note })}
          >
            <TrashIcon />
            {t("common:actions.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {action && action.type !== "review" && (
        <ConfirmDialog
          open
          finalFocus={menuButton}
          onOpenChange={(open) => {
            if (!open) setAction(undefined);
          }}
          level={deleting ? "error" : "warning"}
          title={t(
            deleting ? "admin:notes.delete_title" : "admin:notes.hide_title"
          )}
          icon={deleting ? <TrashIcon /> : <LockKeyholeIcon />}
          confirmLabel={t(
            deleting ? "common:actions.delete" : "admin:notes.hide"
          )}
          onConfirm={confirm}
        >
          <span className="wrap-anywhere">
            {t(deleting ? "admin:notes.delete_body" : "admin:notes.hide_body", {
              author: action.note.user_name || `#${action.note.user_id}`,
              challenge:
                action.note.challenge_title || `#${action.note.challenge_id}`,
            })}
          </span>
        </ConfirmDialog>
      )}
    </div>
  );
}
