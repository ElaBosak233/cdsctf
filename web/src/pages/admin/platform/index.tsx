import { useQueryClient } from "@tanstack/react-query";
import {
  InfoIcon,
  ListEndIcon,
  MegaphoneIcon,
  TagsIcon,
  TextIcon,
  TypeIcon,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { deleteLogo } from "@/api/management/configs/logo";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { TagsField } from "@/components/ui/tags-field";
import { TextField } from "@/components/ui/text-field";
import { AvatarField } from "@/components/widgets/avatar-field";
import type { AdminConfig } from "@/models/config";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError } from "@/utils/query";
import { ConfigForm } from "../_blocks/config-form";

function platformFormValues(meta?: AdminConfig["meta"]) {
  return {
    title: meta?.title ?? "",
    description: meta?.description ?? "",
    keywords: meta?.keywords ?? [],
    highlight_banner: meta?.highlight_banner ?? "",
    footer: meta?.footer ?? "",
    keywordInput: "",
  };
}

export default function Index() {
  const { t } = useTranslation();

  const client = useQueryClient();
  const logoHash = useConfigStore((state) => state.config?.logo_hash);
  const [logoPending, setLogoPending] = useState(false);
  const form = useForm({
    defaultValues: platformFormValues(),
  });
  const keywordInput = form.watch("keywordInput");

  function refreshLogo() {
    return Promise.all([
      client.invalidateQueries({ queryKey: ["configs"] }),
      client.invalidateQueries({ queryKey: ["admin", "config"] }),
    ]);
  }

  async function handleLogoUpload(file: File) {
    if (logoPending) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.error(t("admin:platform.logo_upload.size_error"));
      return;
    }
    setLogoPending(true);
    const id = "logo-upload";
    const progress = (percent: number) =>
      toast.loading(
        t("admin:platform.logo_upload.progress", {
          percent: percent.toFixed(0),
        }),
        { id }
      );
    progress(0);
    try {
      await uploadFile("/api/management/configs/logo", [file], ({ percent }) =>
        progress(percent)
      );
      toast.success(t("admin:platform.logo_upload.success"), { id });
      await refreshLogo();
    } catch (error) {
      await notifyApiError(error, {
        id,
        title: t("admin:platform.logo_upload.error"),
      });
    } finally {
      setLogoPending(false);
    }
  }

  async function handleLogoDelete() {
    if (logoPending || !logoHash) return;
    setLogoPending(true);
    try {
      await deleteLogo();
      toast.success(t("admin:platform.logo_reset.success"));
      await refreshLogo();
    } finally {
      setLogoPending(false);
    }
  }

  return (
    <ConfigForm
      form={form}
      title={t("admin:platform._")}
      heading={t("admin:platform.form.meta._")}
      icon={<InfoIcon />}
      success={t("admin:platform.actions.update.success")}
      toValues={(config) => platformFormValues(config.meta)}
      toRequest={({ keywordInput, ...meta }) => {
        const keyword = keywordInput.trim();
        if (keyword && !meta.keywords.includes(keyword)) {
          meta.keywords = [...meta.keywords, keyword];
        }
        return { meta };
      }}
    >
      <div
        className={cn(["flex", "flex-col", "gap-5", "sm:flex-row", "sm:gap-3"])}
      >
        <div className={cn(["flex", "flex-col", "gap-3", "flex-1", "min-w-0"])}>
          <FormField
            control={form.control}
            name={"title"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel optional>
                  {t("admin:platform.form.meta.title._")}
                </FormLabel>
                <Field>
                  <FieldIcon>
                    <TypeIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      placeholder={t(
                        "admin:platform.form.meta.title.placeholder"
                      )}
                      value={field.value || ""}
                      onChange={field.onChange}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name={"keywords"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel optional>
                  {t("admin:platform.form.meta.keywords._")}
                </FormLabel>
                <Field autoHeight>
                  <FieldIcon>
                    <TagsIcon />
                  </FieldIcon>
                  <FormControl>
                    <TagsField
                      value={field.value}
                      onValueChange={field.onChange}
                      inputValue={keywordInput}
                      onInputValueChange={(value) =>
                        form.setValue("keywordInput", value, {
                          shouldDirty: true,
                        })
                      }
                      commitOnBlur
                      onBlur={field.onBlur}
                      inputRef={field.ref}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <AvatarField
          label={t("admin:platform.logo")}
          src={logoHash && `/api/media?hash=${logoHash}`}
          accept={{ "image/*": [".png", ".jpg", ".jpeg", ".webp"] }}
          square
          className="shrink-0"
          avatarClassName="rounded-md"
          reset={{
            src: "/logo.svg",
            action: t("admin:platform.logo_reset.action"),
            title: t("admin:platform.logo_reset.title"),
            description: t("admin:platform.logo_reset.description"),
          }}
          pending={logoPending}
          onUpload={handleLogoUpload}
          onDelete={handleLogoDelete}
        />
      </div>
      <FormField
        control={form.control}
        name={"description"}
        render={({ field }) => (
          <FormItem className={cn(["w-full"])}>
            <FormLabel optional>
              {t("admin:platform.form.meta.description._")}
            </FormLabel>
            <Field>
              <FieldIcon>
                <TextIcon />
              </FieldIcon>
              <FormControl>
                <TextField
                  {...field}
                  placeholder={t(
                    "admin:platform.form.meta.description.placeholder"
                  )}
                  value={field.value || ""}
                  onChange={field.onChange}
                />
              </FormControl>
            </Field>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name={"highlight_banner"}
        render={({ field }) => (
          <FormItem className={cn(["w-full"])}>
            <FormLabel optional>
              {t("admin:platform.form.meta.highlight_banner._")}
            </FormLabel>
            <Field>
              <FieldIcon>
                <MegaphoneIcon />
              </FieldIcon>
              <FormControl>
                <TextField
                  {...field}
                  value={field.value || ""}
                  onChange={field.onChange}
                />
              </FormControl>
            </Field>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name={"footer"}
        render={({ field }) => (
          <FormItem className={cn(["w-full"])}>
            <FormLabel optional>
              {t("admin:platform.form.meta.footer._")}
            </FormLabel>
            <Field>
              <FieldIcon>
                <ListEndIcon />
              </FieldIcon>
              <FormControl>
                <TextField
                  {...field}
                  value={field.value || ""}
                  onChange={field.onChange}
                />
              </FormControl>
            </Field>
            <FormMessage />
          </FormItem>
        )}
      />
    </ConfigForm>
  );
}
