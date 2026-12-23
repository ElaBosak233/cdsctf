import { zodResolver } from "@hookform/resolvers/zod";
import { InfoIcon, TypeIcon, UserRoundIcon } from "lucide-react";
import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { updateUserProfile } from "@/api/users/me";
import { deleteUserAvatar } from "@/api/users/me/avatar";
import { Field, FieldIcon } from "@/components/ui/field";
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
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { TextField } from "@/components/ui/text-field";
import { AvatarField } from "@/components/widgets/avatar-field";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { UserAccountView } from "@/models/user";
import {
  patchAuthenticatedUser,
  setAuthenticatedUser,
  useAuthStore,
} from "@/storages/auth";
import { useConfigStore } from "@/storages/config";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError } from "@/utils/query";

function profileValues(user: UserAccountView) {
  return {
    username: user.username,
    name: user.name,
    description: user.description ?? "",
  };
}

export default function Index() {
  const { t } = useTranslation();

  const user = useAuthStore((state) => state.user);
  const editorLabelId = useId();
  const sharedStore = useSharedStore();
  const configStore = useConfigStore();
  const [avatarPending, setAvatarPending] = useState(false);

  const formSchema = z.object({
    username: z.string(),
    name: z.string().trim().min(1, t("user:form.name.messages._")),
    description: z.string(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { username: "", name: "", description: "" },
  });
  const { dirty, ready, commit, discard, conflict, resetKey } = useFormDraft(
    form,
    user && profileValues(user),
    user?.id
  );
  const description = useWatch({ control: form.control, name: "description" });
  const { isSubmitting: pending, dirtyFields } = form.formState;
  const disabled =
    !ready || avatarPending || hasPendingImageUpload(description);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!dirty || disabled || pending) return;
    try {
      const res = await updateUserProfile({
        name: dirtyFields.name ? values.name : undefined,
        description: dirtyFields.description ? values.description : undefined,
      });

      commit(profileValues(res.user));
      if (useAuthStore.getState().user?.id === res.user.id)
        setAuthenticatedUser(res.user);
      toast.success(t("user:settings.profile_update_success"));
    } catch (error) {
      await notifyApiError(error);
    }
  }

  async function handleAvatarUpload(file: File) {
    if (pending || avatarPending) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("user:settings.avatar_upload.size_error.title"), {
        description: t("user:settings.avatar_upload.size_error.description"),
      });
      return;
    }

    setAvatarPending(true);
    toast.loading(
      t("user:settings.avatar_upload.progress", {
        percent: "0",
      }),
      {
        id: "user-avatar-upload",
      }
    );

    try {
      const res = await uploadFile<{ user: UserAccountView }>(
        "/api/users/me/avatar",
        [file],
        ({ percent }) => {
          toast.loading(
            t("user:settings.avatar_upload.progress", {
              percent: percent.toFixed(0),
            }),
            {
              id: "user-avatar-upload",
            }
          );
        }
      );
      if (useAuthStore.getState().user?.id === res.user.id)
        setAuthenticatedUser(res.user);
      toast.success(t("user:settings.avatar_upload.success"), {
        id: "user-avatar-upload",
      });
    } catch (error) {
      await notifyApiError(error, {
        id: "user-avatar-upload",
        title: t("user:settings.avatar_upload.error"),
      });
    } finally {
      setAvatarPending(false);
    }
  }

  async function handleAvatarDelete() {
    if (!user || pending || avatarPending) return;

    setAvatarPending(true);
    try {
      await deleteUserAvatar();
      if (useAuthStore.getState().user?.id === user.id)
        patchAuthenticatedUser({ avatar_hash: null });
      toast.success(t("user:settings.avatar_delete_success"));
      sharedStore.setRefresh();
    } finally {
      setAvatarPending(false);
    }
  }

  return (
    <>
      <title>{`${t("user:settings.info")} - ${configStore?.config?.meta?.title}`}</title>
      <div
        className={cn([
          "flex",
          "flex-col",
          "flex-1",
          "p-4",
          "sm:p-6",
          "lg:p-10",
          "xl:mx-50",
          "lg:mx-30",
          "gap-5",
        ])}
      >
        <PageTitle as="h2" icon={<InfoIcon />}>
          {t("user:settings.info")}
        </PageTitle>
        <Separator />
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            autoComplete={"off"}
            className={cn(["flex", "flex-col", "flex-1", "gap-8"])}
          >
            <div
              inert={!ready || pending}
              className={cn([
                "flex",
                "flex-col",
                "lg:flex-row",
                "lg:flex-wrap-reverse",
                "gap-5",
                "items-stretch",
                "lg:items-center",
                "justify-center",
              ])}
            >
              <div
                className={cn([
                  "flex",
                  "flex-col",
                  "gap-8",
                  "flex-1",
                  "w-full",
                  "lg:w-auto",
                  "min-w-0",
                ])}
              >
                <FormField
                  control={form.control}
                  name={"username"}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("user:form.username._")}</FormLabel>
                      <Field>
                        <FieldIcon>
                          <UserRoundIcon />
                        </FieldIcon>
                        <FormControl>
                          <TextField
                            {...field}
                            disabled
                            placeholder={t("user:form.username.placeholder")}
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
                  name={"name"}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("user:form.name._")}</FormLabel>
                      <Field>
                        <FieldIcon>
                          <TypeIcon />
                        </FieldIcon>
                        <FormControl>
                          <TextField
                            {...field}
                            placeholder={t("user:form.name.placeholder")}
                            value={field.value || ""}
                            onChange={field.onChange}
                          />
                        </FormControl>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <AvatarField
                label={t("user:form.avatar")}
                src={user?.avatar_hash && `/api/media?hash=${user.avatar_hash}`}
                fallback={user?.name?.charAt(0)}
                pending={avatarPending}
                onUpload={handleAvatarUpload}
                onDelete={handleAvatarDelete}
              />
            </div>
            <FormField
              control={form.control}
              name={"description"}
              render={({ field }) => (
                <FormItem
                  inert={!ready || pending}
                  className={cn(["flex-1", "flex", "flex-col"])}
                >
                  <FormLabel optional id={editorLabelId}>
                    {t("user:form.description._")}
                  </FormLabel>
                  <FormControl>
                    <MarkdownEditor
                      key={resetKey}
                      {...field}
                      aria-labelledby={editorLabelId}
                      toolbarClassName="flex-wrap"
                      placeholder={t("user:form.description.placeholder")}
                      className={cn(["h-full", "min-h-64"])}
                      value={field.value || ""}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormActions
              dirty={dirty}
              conflict={conflict}
              disabled={disabled}
              pending={pending}
              onDiscard={discard}
              confirmDiscard={dirtyFields.description}
            />
          </form>
        </Form>
      </div>
    </>
  );
}
