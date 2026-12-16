import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  InfoIcon,
  ListEndIcon,
  MegaphoneIcon,
  SaveIcon,
  TagsIcon,
  TextIcon,
  TypeIcon,
  UndoIcon,
} from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { getConfigs, updateConfig } from "@/api/management/configs";
import { deleteLogo } from "@/api/management/configs/logo";
import { Button } from "@/components/ui/button";
import {
  DropZoneArea,
  Dropzone,
  DropzoneTrigger,
  useDropzone,
} from "@/components/ui/dropzone";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Image } from "@/components/ui/image";
import { Label } from "@/components/ui/label";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Separator } from "@/components/ui/separator";
import { TagsField } from "@/components/ui/tags-field";
import { TextField } from "@/components/ui/text-field";
import { useRefresh } from "@/hooks/use-refresh";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError } from "@/utils/query";

export default function Index() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const configStore = useConfigStore();
  const { bump, tick } = useRefresh();
  const { data: config } = useQuery({
    queryKey: ["admin", "config"],
    queryFn: getConfigs,
    select: (response) => response.config,
  });

  const formSchema = z.object({
    meta: z
      .object({
        title: z.string().optional(),
        description: z.string().optional(),
        keywords: z.array(z.string()).optional(),
        highlight_banner: z.string().optional(),
        footer: z.string().optional(),
      })
      .optional(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: config,
  });

  useEffect(() => {
    form.reset(config, {
      keepDefaultValues: false,
    });
  }, [config, form]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!config) return;
    try {
      const response = await updateConfig({ meta: values.meta });
      queryClient.setQueryData(["admin", "config"], response);
      void queryClient.invalidateQueries({ queryKey: ["configs"] });
      toast.success(t("admin:platform.actions.update.success"));
    } catch (error) {
      await notifyApiError(error);
    }
  }

  const iconDropzone = useDropzone({
    onDropFile: async (file) => {
      toast.loading(
        t("admin:platform.logo_upload.progress", {
          percent: "0",
        }),
        {
          id: "logo-upload",
        }
      );
      try {
        await uploadFile(
          "/api/management/configs/logo",
          [file],
          ({ percent }) => {
            toast.loading(
              t("admin:platform.logo_upload.progress", {
                percent: percent.toFixed(0),
              }),
              {
                id: "logo-upload",
              }
            );
          }
        );
        toast.success(t("admin:platform.logo_upload.success"), {
          id: "logo-upload",
        });
      } catch (error) {
        await notifyApiError(error, {
          id: "logo-upload",
          title: t("admin:platform.logo_upload.error"),
        });
      } finally {
        bump();
      }

      return {
        status: "success",
        result: "",
      };
    },
    validation: {
      accept: {
        "image/*": [".png", ".jpg", ".jpeg", ".webp"],
      },
      maxSize: 3 * 1024 * 1024,
      maxFiles: 1,
    },
  });

  async function handleLogoDelete() {
    await deleteLogo();
    toast.success(t("admin:platform.logo_reset.success"));
    bump();
  }

  return (
    <>
      <title>{`${t("admin:platform._")} - ${configStore.config?.meta?.title}`}</title>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          autoComplete={"off"}
          className={cn([
            "flex",
            "flex-col",
            "gap-3",
            "p-4",
            "sm:p-6",
            "lg:p-10",
            "xl:mx-60",
            "lg:mx-30",
            "min-h-(--app-content-height)",
            "relative",
          ])}
        >
          <LoadingOverlay loading={!config} />
          <h2
            className={cn(["flex", "gap-2", "items-center", "text-xl", "mt-2"])}
          >
            <InfoIcon />
            {t("admin:platform.form.meta._")}
          </h2>
          <Separator />
          <div
            className={cn([
              "flex",
              "flex-col",
              "gap-5",
              "sm:flex-row",
              "sm:gap-3",
            ])}
          >
            <div
              className={cn(["flex", "flex-col", "gap-3", "flex-1", "min-w-0"])}
            >
              <FormField
                control={form.control}
                name={"meta.title"}
                render={({ field }) => (
                  <FormItem className={cn(["w-full"])}>
                    <FormLabel>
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
                name={"meta.keywords"}
                render={({ field }) => (
                  <FormItem className={cn(["w-full"])}>
                    <FormLabel>
                      {t("admin:platform.form.meta.keywords._")}
                    </FormLabel>
                    <Field autoHeight>
                      <FieldIcon>
                        <TagsIcon />
                      </FieldIcon>
                      <FormControl>
                        <TagsField
                          value={field.value || []}
                          onValueChange={(value) => field.onChange(value)}
                        />
                      </FormControl>
                    </Field>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div
              className={cn(["space-y-1", "w-full", "sm:w-auto", "shrink-0"])}
            >
              <div
                className={cn([
                  "flex",
                  "gap-3",
                  "items-center",
                  "justify-between",
                ])}
              >
                <Label>{t("admin:platform.logo")}</Label>
                <Button
                  icon={<UndoIcon />}
                  size={"sm"}
                  level={"warning"}
                  square
                  onClick={handleLogoDelete}
                />
              </div>
              <Dropzone {...iconDropzone}>
                <DropZoneArea
                  className={cn([
                    "relative",
                    "aspect-square",
                    "h-27",
                    "p-0",
                    "overflow-hidden",
                  ])}
                >
                  <DropzoneTrigger
                    className={cn([
                      "bg-transparent",
                      "text-center",
                      "h-full",
                      "aspect-square",
                    ])}
                  >
                    <Image
                      src={`/api/configs/logo?t=${tick}`}
                      className={cn([
                        "object-cover",
                        "rounded-md",
                        "overflow-hidden",
                        "aspect-square",
                        "w-full",
                        "select-none",
                      ])}
                      glass={false}
                    />
                  </DropzoneTrigger>
                </DropZoneArea>
              </Dropzone>
            </div>
          </div>
          <FormField
            control={form.control}
            name={"meta.description"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>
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
            name={"meta.highlight_banner"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>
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
            name={"meta.footer"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("admin:platform.form.meta.footer._")}</FormLabel>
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
          <div className={cn(["flex-1"])} />
          <Button
            type={"submit"}
            variant={"solid"}
            size={"lg"}
            icon={<SaveIcon />}
            loading={form.formState.isSubmitting}
            disabled={!config}
            className={cn(["mt-2"])}
          >
            {t("common:actions.save")}
          </Button>
        </form>
      </Form>
    </>
  );
}
