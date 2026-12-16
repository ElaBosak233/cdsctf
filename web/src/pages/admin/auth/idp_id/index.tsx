import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  LayoutTemplateIcon,
  LinkIcon,
  SaveIcon,
  TrashIcon,
  TypeIcon,
  UploadCloudIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import {
  type DiagnosticMarker,
  deleteAdminIdpAvatar,
  getAdminIdp,
  lintIdpScript,
  updateAdminIdp,
} from "@/api/management/idps";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Editor } from "@/components/ui/editor";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useDebounce } from "@/hooks/use-debounce";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError, parseRouteNumericId } from "@/utils/query";

import casScript from "./_blocks/examples/cas.lua?raw";
import defaultScript from "./_blocks/examples/default.lua?raw";
import githubScript from "./_blocks/examples/github.lua?raw";

const scriptTemplates = {
  default: defaultScript,
  github: githubScript,
  cas: casScript,
};

const schema = z.object({
  name: z.string().min(1),
  portal: z.string().optional().nullable(),
  script: z.string().min(1),
});

type IdpForm = z.infer<typeof schema>;

export default function Index() {
  const { t } = useTranslation();
  const { config } = useConfigStore();
  const client = useQueryClient();
  const { idp_id } = useParams<{ idp_id: string }>();
  const idpId = parseRouteNumericId(idp_id);

  const [saving, setSaving] = useState(false);
  const [hasAvatar, setHasAvatar] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);
  const queryKey = ["admin", "idp", idpId];
  const {
    data: idp,
    isLoading,
    isError,
  } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await getAdminIdp(idpId!);
      return res.idp;
    },
    enabled: idpId != null,
  });

  const form = useForm<IdpForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      portal: "",
      script: defaultScript,
    },
  });

  useEffect(() => {
    form.reset(
      {
        name: idp?.name ?? "",
        portal: idp?.portal ?? "",
        script: idp?.script || defaultScript,
      },
      { keepDefaultValues: false }
    );
  }, [idp?.name, idp?.portal, idp?.script, form]);

  const debouncedScript = useDebounce(form.watch("script"), 500);
  const { data: lint = [] } = useQuery<Array<DiagnosticMarker>>({
    queryKey: ["admin", "idp-lint", debouncedScript],
    queryFn: async () => (await lintIdpScript(debouncedScript)).markers,
    enabled: !!idp && !!debouncedScript,
  });

  async function submit(values: IdpForm) {
    if (idpId == null) return;
    setSaving(true);
    try {
      const res = await updateAdminIdp(idpId, {
        ...values,
        portal: values.portal || null,
      });
      toast.success(
        t("admin:idp.actions.update.success", { name: res.idp?.name })
      );
      client.setQueryData(queryKey, res.idp);
      void client.invalidateQueries({ queryKey: ["admin", "idps"] });
      void client.invalidateQueries({ queryKey: ["idps"] });
    } catch (error) {
      await notifyApiError(error);
    } finally {
      setSaving(false);
    }
  }

  function refreshAvatar() {
    void client.invalidateQueries({ queryKey });
    void client.invalidateQueries({ queryKey: ["admin", "idps"] });
    void client.invalidateQueries({ queryKey: ["idps"] });
  }

  async function handleAvatarUpload(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    if (!file || idpId == null) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("admin:idp.avatar_upload.size_error.title"), {
        description: t("admin:idp.avatar_upload.size_error.description"),
      });
      event.target.value = "";
      return;
    }

    toast.loading(
      t("admin:idp.avatar_upload.progress", {
        percent: "0",
      }),
      { id: "idp-avatar-upload" }
    );

    try {
      await uploadFile(
        `/api/management/idps/${idpId}/avatar`,
        [file],
        ({ percent }) => {
          toast.loading(
            t("admin:idp.avatar_upload.progress", {
              percent: percent.toFixed(0),
            }),
            { id: "idp-avatar-upload" }
          );
        }
      );
      toast.success(t("admin:idp.avatar_upload.success"), {
        id: "idp-avatar-upload",
      });
      refreshAvatar();
    } catch (error) {
      await notifyApiError(error, {
        id: "idp-avatar-upload",
        title: t("admin:idp.avatar_upload.error"),
      });
    }
    event.target.value = "";
  }

  async function handleAvatarDelete() {
    if (idpId == null) return;
    try {
      await deleteAdminIdpAvatar(idpId);
      toast.success(t("admin:idp.avatar_delete.success"));
      setHasAvatar(false);
      refreshAvatar();
    } catch (error) {
      await notifyApiError(error);
    }
  }

  if (idpId == null || isError) {
    return (
      <div className="m-auto space-y-4 text-center">
        <p>
          {t(
            idpId == null
              ? "common:errors.not_found"
              : "common:errors.default.title"
          )}
        </p>
        <Button icon={<ArrowLeftIcon />} render={<Link to="/admin/auth" />}>
          {t("admin:auth._")}
        </Button>
      </div>
    );
  }

  return (
    <>
      <title>{`${idp?.name ?? t("admin:idp._")} - ${config?.meta?.title}`}</title>
      <Card
        className={cn([
          "min-h-(--app-content-height)",
          "flex-1",
          "min-w-0",
          "p-4",
          "sm:p-6",
          "xl:p-10",
          "border-y-0",
          "rounded-none",
          "flex",
          "flex-col",
          "xl:rounded-l-none",
        ])}
      >
        <LoadingOverlay loading={isLoading} />
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(submit)}
            autoComplete="off"
            className={cn(["flex", "flex-col", "flex-1", "gap-8"])}
          >
            <div className="flex items-center gap-3">
              <Button
                icon={<ArrowLeftIcon />}
                square
                size="sm"
                aria-label={t("admin:auth._")}
                render={<Link to={`/admin/auth?idp=${idpId}`} />}
              />
              <h1 className="font-semibold text-lg">
                {t("admin:auth.configure")}
              </h1>
            </div>
            <div
              className={cn([
                "flex",
                "flex-col",
                "gap-8",
                "flex-wrap-reverse",
                "lg:flex-row",
              ])}
            >
              <div
                className={cn([
                  "flex",
                  "flex-col",
                  "gap-8",
                  "flex-1",
                  "min-w-0",
                ])}
              >
                <FormField
                  control={form.control}
                  name="name"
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
                            placeholder={t("admin:idp.form.name.placeholder")}
                            value={field.value || ""}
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
                      <FormLabel>{t("admin:idp.form.portal._")}</FormLabel>
                      <Field>
                        <FieldIcon>
                          <LinkIcon />
                        </FieldIcon>
                        <FormControl>
                          <TextField
                            {...field}
                            placeholder={t("admin:idp.form.portal.placeholder")}
                            value={field.value || ""}
                          />
                        </FormControl>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className={cn(["flex", "flex-col", "gap-3"])}>
                <div
                  className={cn([
                    "flex",
                    "gap-3",
                    "items-center",
                    "justify-between",
                  ])}
                >
                  <Label className="py-1.5">{t("admin:idp.form.avatar")}</Label>
                </div>
                <Avatar
                  square
                  className={cn([
                    "h-30",
                    "w-30",
                    "transition-all",
                    "duration-300",
                    "border",
                  ])}
                  src={
                    idp?.avatar_hash
                      ? `/api/media?hash=${idp?.avatar_hash}`
                      : undefined
                  }
                  onLoadingStatusChange={(status) =>
                    setHasAvatar(status === "loaded")
                  }
                  fallback={(idp?.name || form.watch("name") || "I").charAt(0)}
                >
                  <Button
                    type="button"
                    className={cn([
                      "absolute",
                      "top-0",
                      "left-0",
                      "w-full",
                      "h-full",
                      "opacity-0",
                      "backdrop-blur-xs",
                      "transition-all",
                      "hover:opacity-100",
                    ])}
                    onClick={() => {
                      if (hasAvatar) {
                        handleAvatarDelete();
                      } else {
                        avatarInput.current?.click();
                      }
                    }}
                  >
                    <input
                      type="file"
                      className="hidden"
                      ref={avatarInput}
                      accept=".png,.jpg,.jpeg,.webp"
                      onChange={handleAvatarUpload}
                    />
                    {hasAvatar ? (
                      <TrashIcon className={cn(["shrink-0", "text-error"])} />
                    ) : (
                      <UploadCloudIcon className="shrink-0" />
                    )}
                  </Button>
                </Avatar>
              </div>
            </div>

            <FormField
              control={form.control}
              name="script"
              render={({ field }) => (
                <FormItem
                  className={cn(["flex", "flex-1", "flex-col", "gap-3"])}
                >
                  <div className={cn(["flex", "flex-col", "gap-3"])}>
                    <FormLabel>{t("admin:idp.form.script._")}</FormLabel>
                    <Field size="sm" className={cn(["w-full"])}>
                      <FieldIcon>
                        <LayoutTemplateIcon />
                      </FieldIcon>
                      <Select
                        onValueChange={(value) => {
                          const key = value as keyof typeof scriptTemplates;
                          form.setValue("script", scriptTemplates[key]);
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
                      lang="lua"
                      showLineNumbers
                      className={cn(["min-h-96", "flex-1"])}
                      value={field.value}
                      onChange={field.onChange}
                      diagnostics={lint}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              variant="solid"
              level="primary"
              size="lg"
              icon={<SaveIcon />}
              disabled={!idp}
              loading={saving}
            >
              {t("common:actions.save")}
            </Button>
          </form>
        </Form>
      </Card>
    </>
  );
}
