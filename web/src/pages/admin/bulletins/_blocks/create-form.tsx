import { useQueryClient } from "@tanstack/react-query";
import { SaveIcon } from "lucide-react";
import { lazy, Suspense, useId, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  type CreateBulletinRequest,
  createBulletin,
  invalidateBulletins,
} from "@/api/management/bulletins";
import { Button } from "@/components/ui/button";
import { DialogFormFields, DialogFormFooter } from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPendingImageUpload } from "@/utils/markdown-upload";
import { notifyApiError } from "@/utils/query";
import { BulletinTitleField } from "./title-field";

const MarkdownEditor = lazy(async () => ({
  default: (await import("@/components/ui/markdown-editor")).MarkdownEditor,
}));

export default function CreateForm({ onCreated }: { onCreated: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const labelId = useId();
  const formElement = useRef<HTMLFormElement>(null);
  const form = useForm<CreateBulletinRequest>({
    defaultValues: { title: "", content: "" },
  });
  const { isDirty, isSubmitting } = form.formState;
  const uploading = useWatch({
    control: form.control,
    name: "content",
    compute: hasPendingImageUpload,
  });

  async function save({ title, content }: CreateBulletinRequest) {
    if (isSubmitting || hasPendingImageUpload(content)) return;
    try {
      await createBulletin({ title: title.trim(), content });
      if (formElement.current) onCreated();
      void invalidateBulletins(client);
      toast.success(t("bulletin:editor.saved"));
    } catch (error) {
      await notifyApiError(error);
    }
  }

  return (
    <Form {...form}>
      <form
        ref={formElement}
        autoComplete="off"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-5"
        onSubmit={form.handleSubmit(save)}
      >
        <DialogFormFields>
          <BulletinTitleField size="sm" />
          <FormField
            control={form.control}
            name="content"
            render={({ field }) => (
              <FormItem>
                <FormLabel id={labelId} optional>
                  {t("bulletin:editor.content")}
                </FormLabel>
                <Suspense
                  fallback={
                    <Skeleton aria-busy className="h-64 border bg-input" />
                  }
                >
                  <FormControl>
                    <MarkdownEditor
                      {...field}
                      className="h-64 min-w-0"
                      toolbarClassName="flex-wrap"
                      aria-labelledby={labelId}
                      placeholder={t("bulletin:editor.placeholder")}
                    />
                  </FormControl>
                </Suspense>
                <FormMessage />
              </FormItem>
            )}
          />
        </DialogFormFields>
        <DialogFormFooter dirty={isDirty} pending={isSubmitting}>
          <Button
            type="submit"
            variant="solid"
            icon={<SaveIcon />}
            loading={isSubmitting}
            disabled={uploading}
          >
            {t("bulletin:editor.save_draft")}
          </Button>
        </DialogFormFooter>
      </form>
    </Form>
  );
}
