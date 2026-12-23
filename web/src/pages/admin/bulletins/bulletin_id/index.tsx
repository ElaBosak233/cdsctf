import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HTTPError } from "ky";
import { ChevronLeftIcon, MegaphoneIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { invalidateBulletins } from "@/api/management/bulletins";
import {
  adminBulletinKey,
  getAdminBulletin,
  updateBulletin,
} from "@/api/management/bulletins/bulletin_id";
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
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { hasPendingImageUpload } from "@/components/ui/markdown-editor";
import {
  MarkdownPreviewButton,
  MarkdownPreviewEditor,
} from "@/components/ui/markdown-preview";
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { Bulletin } from "@/models/bulletin";
import { useConfigStore } from "@/storages/config";
import { uploadFile } from "@/utils/file";
import { notifyApiError } from "@/utils/query";
import { BulletinStatus } from "../_blocks/status";
import { BulletinTitleField } from "../_blocks/title-field";
import { type Cover, CoverField } from "./_blocks/cover-field";

const listPath = "/admin/bulletins";

type EditorValues = Pick<Bulletin, "title" | "content" | "updated_at"> & {
  cover: Cover;
};

function editorValues(bulletin: Bulletin): EditorValues {
  return {
    title: bulletin.title,
    content: bulletin.content,
    cover: bulletin.cover_hash,
    updated_at: bulletin.updated_at,
  };
}

function BulletinForm({ bulletin }: { bulletin: Bulletin }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const labelId = useId();
  const [preview, setPreview] = useState(false);
  const [choosingCover, setChoosingCover] = useState(false);
  const uploaded = useRef<{ file: File; hash: string } | null>(null);
  const snapshot = editorValues(bulletin);
  const form = useForm<EditorValues>({ defaultValues: snapshot });
  const { dirty, ready, commit, discard, conflict, resetKey } = useFormDraft(
    form,
    snapshot,
    bulletin.id
  );
  const uploading = hasPendingImageUpload(form.watch("content"));
  const pending = form.formState.isSubmitting;
  const disabled = !ready || uploading || choosingCover || conflict;

  async function resolveCover(cover: Cover) {
    if (!(cover instanceof File)) return cover;
    // A failed save can be retried without uploading the same file twice.
    if (uploaded.current?.file === cover) return uploaded.current.hash;
    const { hash } = await uploadFile<{ hash: string }>("/api/media", [cover]);
    uploaded.current = { file: cover, hash };
    return hash;
  }

  async function save(values: EditorValues) {
    if (disabled || pending || !dirty || hasPendingImageUpload(values.content))
      return;
    if (bulletin.published && !values.content.trim()) {
      setPreview(false);
      form.setError("content", { message: t("bulletin:content_required") });
      return;
    }
    try {
      const result = await updateBulletin(bulletin.id, {
        title: values.title.trim(),
        content: values.content,
        cover_hash: await resolveCover(values.cover),
        updated_at: values.updated_at,
      });
      commit(editorValues(result.bulletin));
      client.setQueryData(adminBulletinKey(bulletin.id), result);
      uploaded.current = null;
      void invalidateBulletins(client);
      toast.success(t("bulletin:editor.saved"));
    } catch (error) {
      if (error instanceof HTTPError && error.response.status === 409) {
        void invalidateBulletins(client);
      }
      await notifyApiError(error);
    }
  }

  return (
    <Form {...form}>
      <form
        autoComplete="off"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-5"
        onSubmit={form.handleSubmit(save)}
      >
        <div
          className="flex min-w-0 flex-1 flex-col gap-5"
          inert={!ready || pending}
        >
          <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_13rem] sm:gap-8">
            <div className="flex min-w-0 flex-col justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <Button
                  render={<Link to={listPath} />}
                  aria-label={t("bulletin:editor.back")}
                  icon={<ChevronLeftIcon />}
                  square
                  size="sm"
                  className="shrink-0 px-0"
                />
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                  <PageTitle icon={<MegaphoneIcon />}>
                    {t("bulletin:editor.edit")}
                  </PageTitle>
                  <BulletinStatus published={bulletin.published} />
                </div>
              </div>
              <Separator />
              <BulletinTitleField size="md" />
            </div>
            <FormField
              control={form.control}
              name="cover"
              render={({ field }) => (
                <CoverField
                  key={resetKey}
                  value={field.value}
                  onChange={field.onChange}
                  pending={choosingCover}
                  setPending={setChoosingCover}
                />
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="content"
            render={({ field }) => (
              <FormItem className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <FormLabel id={labelId} optional={!bulletin.published}>
                    {t("bulletin:editor.content")}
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
                    preview={preview}
                    skipHtml
                    emptyText={t("bulletin:editor.empty")}
                    aria-labelledby={labelId}
                    placeholder={t("bulletin:editor.placeholder")}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormActions
          pending={pending || choosingCover}
          disabled={disabled}
          conflict={conflict}
          dirty={dirty}
          confirmDiscard
          onDiscard={() => {
            uploaded.current = null;
            discard();
          }}
        />
      </form>
    </Form>
  );
}

export default function Index() {
  const { t } = useTranslation();
  const { bulletin_id } = useParams();
  const siteTitle = useConfigStore((state) => state.config?.meta?.title);
  const id = Number(bulletin_id) || 0;
  const valid =
    /^\d+$/.test(bulletin_id ?? "") && Number.isSafeInteger(id) && id > 0;
  const query = useQuery({
    queryKey: adminBulletinKey(id),
    queryFn: () => getAdminBulletin(id),
    enabled: valid,
    gcTime: 0,
    retry: false,
    meta: { suppressErrorToast: true },
  });

  return (
    <div className="relative mx-auto flex w-full min-w-0 max-w-5xl flex-1 flex-col p-4 sm:p-6 lg:p-8">
      <title>{`${t("bulletin:editor.edit")} - ${siteTitle}`}</title>
      {!query.data ? (
        query.isLoading ? (
          <LoadingOverlay loading />
        ) : (
          <div className="m-auto flex flex-col items-center gap-4 text-sm">
            <p role="alert">{t("bulletin:failed")}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                render={<Link to={listPath} />}
                icon={<ChevronLeftIcon />}
              >
                {t("bulletin:editor.back")}
              </Button>
              {valid && (
                <Button variant="outline" onClick={() => void query.refetch()}>
                  {t("bulletin:retry")}
                </Button>
              )}
            </div>
          </div>
        )
      ) : (
        <BulletinForm
          key={query.data.bulletin.id}
          bulletin={query.data.bulletin}
        />
      )}
    </div>
  );
}
