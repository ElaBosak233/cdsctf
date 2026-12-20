import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HTTPError } from "ky";
import {
  GlobeIcon,
  LockKeyholeIcon,
  NotebookPenIcon,
  RefreshCwIcon,
} from "lucide-react";
import { useContext, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  getMyNotes,
  type SaveNoteRequest,
  saveMyNote,
} from "@/api/users/me/notes";
import { Button } from "@/components/ui/button";
import { FormActions } from "@/components/ui/form-actions";
import { Label } from "@/components/ui/label";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { hasPendingImageUpload } from "@/components/ui/markdown-editor";
import {
  MarkdownPreviewButton,
  MarkdownPreviewEditor,
} from "@/components/ui/markdown-preview";
import { PageTitle } from "@/components/ui/page-title";
import { Switch } from "@/components/ui/switch";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { NoteView } from "@/models/note";
import { useAuthStore } from "@/storages/auth";
import { notifyApiError } from "@/utils/query";
import { Context } from "../context";

type NoteValues = Omit<SaveNoteRequest, "challenge_id">;

function noteValues(note?: NoteView): NoteValues {
  return {
    content: note?.content ?? "",
    public: note?.public ?? false,
    // Keep the version the author started editing, even after a background refresh.
    expected_id: note?.id,
    expected_updated_at: note?.updated_at,
  };
}

function NoteSection() {
  const { t } = useTranslation();
  const userId = useAuthStore((state) => state.user?.id);
  const { challenge } = useContext(Context);
  const challengeId = challenge?.id;
  const queryClient = useQueryClient();
  const labelId = useId();
  const queryKey = ["my_note", userId, challengeId];
  const { data, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => getMyNotes({ challenge_id: challengeId }),
    enabled:
      userId != null && challengeId != null && Number.isFinite(challengeId),
    gcTime: 0,
  });
  const note = data?.notes.find(
    (entry) => entry.user_id === userId && entry.challenge_id === challengeId
  );
  const form = useForm<NoteValues>({ defaultValues: noteValues() });
  const { dirty, ready, commit, discard, conflict, resetKey } = useFormDraft(
    form,
    data && noteValues(note),
    `${userId}:${challengeId}`
  );
  const [content, isPublic] = useWatch({
    control: form.control,
    name: ["content", "public"],
  });
  const [preview, setPreview] = useState(false);
  const pending = form.formState.isSubmitting;
  const uploading = hasPendingImageUpload(content);
  const VisibilityIcon = isPublic ? GlobeIcon : LockKeyholeIcon;

  async function onSubmit(values: NoteValues) {
    if (
      !dirty ||
      conflict ||
      !ready ||
      pending ||
      hasPendingImageUpload(values.content) ||
      challengeId == null ||
      userId == null ||
      userId !== useAuthStore.getState().user?.id
    )
      return;
    try {
      const { note: saved } = await saveMyNote({
        ...values,
        challenge_id: challengeId,
      });
      if (saved.user_id !== userId || saved.challenge_id !== challengeId) {
        void refetch();
        return;
      }
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, { notes: [saved], total: 1 });
      commit(noteValues(saved));
      void queryClient.invalidateQueries({
        queryKey: ["public_notes", challengeId],
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "notes"] });
      toast.success(t("challenge:note_save_success"));
    } catch (error) {
      if (error instanceof HTTPError && error.response.status === 409) {
        void refetch();
      }
      await notifyApiError(error);
    }
  }

  if (!ready) {
    return (
      <div className="relative flex flex-1 items-center justify-center">
        {isError ? (
          <Button
            variant="outline"
            icon={<RefreshCwIcon />}
            onClick={() => refetch()}
          >
            {t("common:actions.refresh")}
          </Button>
        ) : (
          <LoadingOverlay loading />
        )}
      </div>
    );
  }

  return (
    <form
      aria-label={t("common:note_editor.title")}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-2">
        <PageTitle as="h2" id={labelId} icon={<NotebookPenIcon />}>
          {t("common:note_editor.title")}
        </PageTitle>
        <div className="ms-auto flex flex-wrap items-center justify-end gap-3">
          <div className="flex items-center gap-2">
            <Label
              htmlFor="note-public"
              className="flex cursor-pointer items-center gap-1.5"
            >
              <VisibilityIcon className="size-4 text-muted-foreground" />
              {t(
                isPublic
                  ? "common:note_editor.public"
                  : "common:note_editor.private"
              )}
            </Label>
            <Switch
              id="note-public"
              aria-label={t("common:note_editor.make_public")}
              checked={isPublic}
              disabled={pending}
              onCheckedChange={(value) =>
                form.setValue("public", value, { shouldDirty: true })
              }
            />
          </div>
          <MarkdownPreviewButton
            preview={preview}
            disabled={uploading || pending}
            onPreviewChange={setPreview}
          />
        </div>
      </header>
      <MarkdownPreviewEditor
        key={resetKey}
        skipHtml
        framed={false}
        preview={preview}
        emptyText={t("challenge:note_empty")}
        aria-labelledby={labelId}
        className="min-h-48"
        inert={pending}
        placeholder={t("challenge:note_placeholder")}
        value={content}
        onChange={(value) =>
          form.setValue("content", value, { shouldDirty: true })
        }
      />
      <FormActions
        dirty={dirty}
        pending={pending}
        disabled={uploading || conflict}
        conflict={conflict}
        guard={dirty && form.formState.defaultValues?.expected_id != null}
        confirmDiscard={!!form.formState.dirtyFields.content}
        onDiscard={discard}
      />
    </form>
  );
}

export { NoteSection };
