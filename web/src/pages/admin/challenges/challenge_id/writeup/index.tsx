import { zodResolver } from "@hookform/resolvers/zod";
import { EyeIcon, PencilLineIcon } from "lucide-react";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { updateWriteup } from "@/api/management/challenges/challenge_id/writeup";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { FormActions } from "@/components/ui/form-actions";
import {
  hasPendingImageUpload,
  MarkdownEditor,
} from "@/components/ui/markdown-editor";
import { MarkdownRender } from "@/components/ui/markdown-render";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Typography } from "@/components/ui/typography";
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
                  <Button
                    size="sm"
                    variant="outline"
                    icon={preview ? <PencilLineIcon /> : <EyeIcon />}
                    disabled={uploading || pending}
                    onClick={() => setPreview(!preview)}
                  >
                    {t(
                      preview ? "common:actions.edit" : "common:actions.preview"
                    )}
                  </Button>
                </div>
                <div className="grid min-h-64 flex-1 grid-cols-1 grid-rows-1">
                  {/* Keep the editor mounted to preserve the selection and undo history. */}
                  <FormControl>
                    <MarkdownEditor
                      key={resetKey}
                      {...field}
                      aria-labelledby={editorLabelId}
                      placeholder={t("challenge:form.writeup.placeholder")}
                      className={cn(
                        "col-start-1 row-start-1",
                        preview && "invisible"
                      )}
                      toolbarClassName="flex-wrap"
                    />
                  </FormControl>
                  {preview && (
                    <ScrollArea className="col-start-1 row-start-1 overflow-hidden rounded-md border bg-card [contain:size]">
                      {field.value.trim() ? (
                        <Typography
                          className="p-4"
                          aria-labelledby={editorLabelId}
                        >
                          <MarkdownRender src={field.value} />
                        </Typography>
                      ) : (
                        <p className="p-4 text-center text-sm text-muted-foreground">
                          {t("challenge:writeup_empty")}
                        </p>
                      )}
                    </ScrollArea>
                  )}
                </div>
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
