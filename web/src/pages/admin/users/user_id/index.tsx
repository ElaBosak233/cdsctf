import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { InfoIcon, UserRoundIcon } from "lucide-react";
import { useContext, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { updateUser } from "@/api/management/users/user_id";
import {
  deleteAdminUserAvatar,
  uploadAdminUserAvatar,
} from "@/api/management/users/user_id/avatar";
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
import { PERMISSIONS, type UserAccountView } from "@/models/user";
import {
  patchAuthenticatedUser,
  setAuthenticatedUser,
  useAuthStore,
} from "@/storages/auth";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { PermissionChecklist } from "../_blocks/permission-checklist";
import { Context, userKey } from "./context";

function profileValues(user: UserAccountView) {
  return {
    username: user.username,
    name: user.name,
    permissions: [...new Set(user.permissions)].sort(),
    description: user.description ?? "",
  };
}

export default function Index() {
  const { t } = useTranslation();

  const { user } = useContext(Context);
  const client = useQueryClient();
  const editorLabelId = useId();
  const sharedStore = useSharedStore();
  const [avatarPending, setAvatarPending] = useState(false);

  const formSchema = z.object({
    username: z.string(),
    name: z.string().trim().min(1, t("user:form.name.messages._")),
    permissions: z.array(z.enum(PERMISSIONS)),
    description: z.string(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      username: "",
      name: "",
      permissions: [],
      description: "",
    },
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

  function applyAvatar(updated: UserAccountView) {
    client.setQueryData(userKey(updated.id), updated);
    if (useAuthStore.getState().user?.id === updated.id) {
      patchAuthenticatedUser({ avatar_hash: updated.avatar_hash });
    }
    void client.invalidateQueries({ queryKey: ["users"] });
    void client.invalidateQueries({ queryKey: ["user", updated.id] });
  }

  async function handleAvatarUpload(file: File) {
    if (!user || pending || avatarPending) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("user:settings.avatar_upload.size_error.title"), {
        description: t("user:settings.avatar_upload.size_error.description"),
      });
      return;
    }
    setAvatarPending(true);
    const id = `admin-user-avatar-upload-${user.id}`;
    const progress = (percent: number) =>
      toast.loading(
        t("user:settings.avatar_upload.progress", {
          percent: percent.toFixed(0),
        }),
        { id, description: undefined }
      );
    progress(0);
    try {
      const res = await uploadAdminUserAvatar(user.id, file, progress);
      applyAvatar(res.user);
      toast.success(t("user:settings.avatar_upload.success"), { id });
    } catch (error) {
      await notifyApiError(error, {
        id,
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
      const res = await deleteAdminUserAvatar(user.id);
      applyAvatar(res.user);
      toast.success(t("user:settings.avatar_delete_success"));
    } finally {
      setAvatarPending(false);
    }
  }

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!user || !dirty || disabled || pending) return;
    try {
      const res = await updateUser({
        id: user.id,
        name: dirtyFields.name ? values.name : undefined,
        permissions: dirtyFields.permissions ? values.permissions : undefined,
        description: dirtyFields.description ? values.description : undefined,
      });
      commit(profileValues(res.user));
      client.setQueryData(userKey(res.user.id), res.user);
      if (useAuthStore.getState().user?.id === res.user.id) {
        setAuthenticatedUser(res.user);
      }
      sharedStore.setRefresh();
      toast.success(
        t("user:actions.update.success", { username: res.user?.username })
      );
    } catch (error) {
      await notifyApiError(error);
    }
  }

  return (
    <div className={cn(["flex", "flex-col", "gap-5", "flex-1"])}>
      <PageTitle as="h2" icon={<InfoIcon />}>
        {t("user:edit.info")}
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
            className="flex min-w-0 flex-col gap-5 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-8">
              <FormField
                control={form.control}
                name={"username"}
                render={({ field }) => (
                  <FormItem className={cn(["w-full"])}>
                    <FormLabel>{t("user:form.username._")}</FormLabel>
                    <Field disabled>
                      <FieldIcon>
                        <UserRoundIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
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
                  <FormItem className={cn(["w-full"])}>
                    <FormLabel>{t("user:form.name._")}</FormLabel>
                    <Field>
                      <FieldIcon>
                        <UserRoundIcon />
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
              fallback={user?.username?.charAt(0)}
              pending={avatarPending}
              onUpload={handleAvatarUpload}
              onDelete={handleAvatarDelete}
            />
          </div>

          <FormField
            control={form.control}
            name="permissions"
            render={({ field }) => (
              <FormItem inert={!ready || pending}>
                <PermissionChecklist
                  value={field.value}
                  onChange={field.onChange}
                />
                <FormMessage />
              </FormItem>
            )}
          />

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
                    value={field.value ?? ""}
                    className={cn(["h-full", "min-h-64"])}
                    tabSize={2}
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
  );
}
