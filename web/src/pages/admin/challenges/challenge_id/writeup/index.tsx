import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { updateWriteup } from "@/api/management/challenges/challenge_id/writeup";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { FormActions } from "@/components/ui/form-actions";
import { hasPendingImageUpload } from "@/components/ui/markdown-editor";
import {
  MarkdownPreviewButton,
  MarkdownPreviewEditor,
} from "@/components/ui/markdown-preview";
import { useFormDraft } from "@/hooks/use-form-draft";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { useChallengeEditor } from "../context";

export default function Index() {
  const { t } = useTranslation();

  const { challenge, saved } = useChallengeEditor();
  const editorLabelId = useId();
  const [preview, setPreview] = useState(false);

  const formSchema = z.object({
    writeup: z.string(),
  });

  const snapshot = { writeup: challenge.writeup ?? "" };
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: snapshot,
  });
  const { dirty, ready, discard, commit, conflict, resetKey } = useFormDraft(
    form,
    snapshot,
    challenge.id
  );

  const pending = form.formState.isSubmitting;
  const uploading = hasPendingImageUpload(form.watch("writeup"));

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!ready || !dirty || pending || hasPendingImageUpload(values.writeup))
      return;
    try {
      const res = await updateWriteup({
        id: challenge.id,
        writeup: values.writeup,
      });
      commit({ writeup: res.challenge.writeup ?? "" });
      saved(res.challenge);
      toast.success(
        t("challenge:actions.writeup_update.success", {
          title: res?.challenge?.title,
        })
      );
    } catch (error) {
      await notifyApiError(error);
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        autoComplete={"off"}
        className={cn(["flex", "flex-col", "flex-1", "gap-8"])}
      >
        <div
          className="flex min-w-0 flex-1 flex-col gap-8"
          inert={!ready || pending}
        >
          <FormField
            control={form.control}
            name={"writeup"}
            render={({ field }) => (
              <FormItem className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <FormLabel id={editorLabelId} optional>
                    {t("common:writeup")}
                  </FormLabel>
                  <MarkdownPreviewButton
                    preview={preview}
                    disabled={uploading || pending}
                    onPreviewChange={setPreview}
                  />
                </div>
                <FormControl>
                  <MarkdownPreviewEditor
                    key={resetKey}
                    {...field}
                    preview={preview}
                    emptyText={t("challenge:writeup_empty")}
                    aria-labelledby={editorLabelId}
                    placeholder={t("challenge:form.writeup.placeholder")}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormActions
          dirty={dirty}
          pending={pending}
          conflict={conflict}
          disabled={!ready || uploading}
          onDiscard={discard}
          confirmDiscard
        />
      </form>
    </Form>
  );
}
