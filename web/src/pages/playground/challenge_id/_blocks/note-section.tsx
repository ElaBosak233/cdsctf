import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeIcon, PencilLineIcon, RefreshCwIcon } from "lucide-react";
import { useContext, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { getMyNotes, saveMyNote } from "@/api/users/me/notes";
import { Button } from "@/components/ui/button";
import { CheckboxOption } from "@/components/ui/checkbox";
import { FormActions } from "@/components/ui/form-actions";
import { OptionalMark } from "@/components/ui/label";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import {
  hasPendingImageUpload,
  MarkdownEditor,
} from "@/components/ui/markdown-editor";
import { MarkdownRender } from "@/components/ui/markdown-render";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Typography } from "@/components/ui/typography";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { NoteView } from "@/models/note";
import { useAuthStore } from "@/storages/auth";
import { notifyApiError } from "@/utils/query";
import { Context } from "../context";

type NoteValues = Pick<NoteView, "content" | "public">;

function noteValues(note?: NoteView): NoteValues {
  return { content: note?.content ?? "", public: note?.public ?? false };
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
  });
  const note = data?.notes?.[0];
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

  async function onSubmit(values: NoteValues) {
    if (!dirty || !ready || pending || uploading || challengeId == null) return;
    try {
      const { note: saved } = await saveMyNote({
        ...values,
        challenge_id: challengeId,
      });
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, { notes: [saved], total: 1 });
      commit(noteValues(saved));
      void queryClient.invalidateQueries({
        queryKey: ["public_notes", challengeId],
      });
      toast.success(t("challenge:note_save_success"));
    } catch (error) {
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
      aria-label={t("challenge:note")}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <div className="flex flex-wrap items-center justify-end gap-2">
        <h3 id={labelId} className="me-auto font-medium text-sm">
          {t("challenge:note")}
          <OptionalMark />
        </h3>
        <CheckboxOption
          id="note-public"
          checked={isPublic}
          disabled={pending}
          onCheckedChange={(value) =>
            form.setValue("public", value, { shouldDirty: true })
          }
        >
          {t("challenge:list.visibility.public")}
        </CheckboxOption>
        <Button
          size="sm"
          variant="outline"
          disabled={uploading || pending}
          icon={preview ? <PencilLineIcon /> : <EyeIcon />}
          onClick={() => setPreview(!preview)}
        >
          {t(preview ? "common:actions.edit" : "common:actions.preview")}
        </Button>
      </div>
      <div className="min-h-40 flex-1" inert={pending}>
        {preview ? (
          <ScrollArea className="h-full min-h-0 overflow-hidden">
            <Typography className="p-4">
              <MarkdownRender src={content} />
            </Typography>
          </ScrollArea>
        ) : (
          <MarkdownEditor
            key={resetKey}
            aria-labelledby={labelId}
            className="h-full"
            toolbarClassName="flex-wrap"
            placeholder={t("challenge:note_placeholder")}
            value={content}
            onChange={(value) =>
              form.setValue("content", value, { shouldDirty: true })
            }
          />
        )}
      </div>
      <FormActions
        dirty={dirty}
        pending={pending}
        disabled={uploading}
        conflict={conflict}
        guard={dirty && !!note}
        confirmDiscard={!!form.formState.dirtyFields.content}
        onDiscard={discard}
      />
    </form>
  );
}

export { NoteSection };
