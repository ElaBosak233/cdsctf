import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutTemplateIcon, LinkIcon, TypeIcon } from "lucide-react";
import { useId } from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { deleteAdminIdpAvatar, lintIdpScript } from "@/api/management/idps";
import { Editor } from "@/components/ui/editor";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { AvatarField } from "@/components/widgets/avatar-field";
import { useDebounce } from "@/hooks/use-debounce";
import type { IdpView } from "@/models/idp";
import { uploadFile } from "@/utils/file";
import { notifyApiError } from "@/utils/query";
import casScript from "../idp_id/_blocks/examples/cas.lua?raw";
import defaultScript from "../idp_id/_blocks/examples/default.lua?raw";
import githubScript from "../idp_id/_blocks/examples/github.lua?raw";
import type { MethodValues } from "./registration-rule";

const scriptTemplates = {
  default: defaultScript,
  github: githubScript,
  cas: casScript,
};

interface ServiceFieldsProps {
  idp: IdpView;
  resetKey: string;
  avatarPending: boolean;
  setAvatarPending: (pending: boolean) => void;
}

export function ServiceFields({
  idp,
  resetKey,
  avatarPending,
  setAvatarPending,
}: ServiceFieldsProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const form = useFormContext<MethodValues>();
  const editorLabelId = useId();
  const script = useDebounce(form.watch("script"), 500);
  const { data: lint = [] } = useQuery({
    queryKey: ["admin", "idp-lint", script],
    queryFn: async () => (await lintIdpScript(script)).markers,
    enabled: !!script,
  });

  function refreshAvatar() {
    void client.invalidateQueries({ queryKey: ["idps"] });
    void client.invalidateQueries({ queryKey: ["idp", idp.id] });
    return client.invalidateQueries({ queryKey: ["admin", "idps"] });
  }

  async function handleAvatarUpload(file: File) {
    if (avatarPending || form.formState.isSubmitting) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("admin:idp.avatar_upload.size_error.title"), {
        description: t("admin:idp.avatar_upload.size_error.description"),
      });
      return;
    }

    const id = `idp-avatar-upload-${idp.id}`;
    const progress = (percent: number) =>
      toast.loading(
        t("admin:idp.avatar_upload.progress", { percent: percent.toFixed(0) }),
        { id, description: undefined }
      );
    setAvatarPending(true);
    progress(0);
    try {
      await uploadFile(
        `/api/management/idps/${idp.id}/avatar`,
        [file],
        ({ percent }) => progress(percent)
      );
      toast.success(t("admin:idp.avatar_upload.success"), { id });
      await refreshAvatar();
    } catch (error) {
      await notifyApiError(error, {
        id,
        title: t("admin:idp.avatar_upload.error"),
      });
    } finally {
      setAvatarPending(false);
    }
  }

  async function handleAvatarDelete() {
    if (avatarPending || form.formState.isSubmitting) return;
    setAvatarPending(true);
    try {
      await deleteAdminIdpAvatar(idp.id);
      toast.success(t("admin:idp.avatar_delete.success"));
      await refreshAvatar();
    } finally {
      setAvatarPending(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-5 border-t pt-6 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <FormField
            control={form.control}
            name="name"
            rules={{
              validate: (value) =>
                !!value.trim() || t("admin:idp.form.name.message"),
            }}
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("admin:idp.form.name._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <TypeIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      maxLength={127}
                      placeholder={t("admin:idp.form.name.placeholder")}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="portal"
            render={({ field }) => (
              <FormItem>
                <FormLabel optional>{t("admin:idp.form.portal._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <LinkIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      placeholder={t("admin:idp.form.portal.placeholder")}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <AvatarField
          label={t("admin:idp.form.avatar")}
          src={idp.avatar_hash && `/api/media?hash=${idp.avatar_hash}`}
          fallback={idp.name.charAt(0)}
          square
          pending={avatarPending}
          onUpload={handleAvatarUpload}
          onDelete={handleAvatarDelete}
        />
      </div>
      <FormField
        control={form.control}
        name="script"
        rules={{
          validate: (value) =>
            !!value.trim() || t("common:validation.required"),
        }}
        render={({ field }) => (
          <FormItem className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-col gap-3">
              <FormLabel id={editorLabelId}>
                {t("admin:idp.form.script._")}
              </FormLabel>
              <Field size="sm" className="w-full">
                <FieldIcon>
                  <LayoutTemplateIcon />
                </FieldIcon>
                <Select
                  value={
                    Object.entries(scriptTemplates).find(
                      ([, script]) => script === field.value
                    )?.[0] ?? null
                  }
                  onValueChange={(value) => {
                    const key = value as keyof typeof scriptTemplates;
                    field.onChange(scriptTemplates[key]);
                  }}
                >
                  <SelectTrigger
                    aria-label={t("admin:idp.form.script.templates._")}
                  >
                    <SelectValue
                      placeholder={t(
                        "admin:idp.form.script.templates.placeholder"
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">
                      {t("admin:idp.form.script.templates.default")}
                    </SelectItem>
                    <SelectItem value="github">
                      {t("admin:idp.form.script.templates.oauth")}
                    </SelectItem>
                    <SelectItem value="cas">
                      {t("admin:idp.form.script.templates.cas")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <FormControl>
              <Editor
                key={resetKey}
                lang="lua"
                aria-labelledby={editorLabelId}
                showLineNumbers
                className="min-h-80 flex-1"
                value={field.value}
                onChange={field.onChange}
                diagnostics={lint}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
