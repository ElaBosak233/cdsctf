import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckIcon,
  KeyIcon,
  MailIcon,
  UserRoundCheckIcon,
  UserRoundIcon,
  UserRoundPlusIcon,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { createUser } from "@/api/management/users";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DialogBody,
  DialogFormFields,
  DialogFormFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { TextField } from "@/components/ui/text-field";
import { EmailDomainHint } from "@/components/widgets/email-domain-hint";
import { useEmailValidation } from "@/hooks/use-email-validation";
import { PERMISSIONS } from "@/models/user";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { PermissionChecklist } from "./permission-checklist";

interface CreateUserDialogProps {
  onClose: () => void;
}

function CreateUserDialog(props: CreateUserDialogProps) {
  const { onClose } = props;
  const { t } = useTranslation();
  const emailValidation = useEmailValidation(t("user:form.email.message"));

  const sharedStore = useSharedStore();

  const formSchema = z.object({
    username: z
      .string()
      .min(3, { message: t("user:form.username.messages.min") }),
    name: z.string().min(2, { message: t("user:form.name.messages._") }),
    email: emailValidation.schema,
    password: z
      .string()
      .min(6, { message: t("user:form.password.messages.min") }),
    permissions: z.array(z.enum(PERMISSIONS)),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onChange",
    defaultValues: {
      permissions: [],
      username: "",
      name: "",
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      await createUser({
        ...values,
      });
      toast.success(
        t("user:actions.create.success", { username: values.username })
      );
      sharedStore.setRefresh();
      onClose();
    } catch (error) {
      if (emailValidation.handleServerError(error, form.setError)) return;
      await notifyApiError(error);
    }
  }

  return (
    <Card
      className={cn([
        "min-h-0",
        "w-full",
        "max-w-xl",
        "rounded-elevated",
        "shadow-lg",
        "overflow-hidden",
        "flex",
        "flex-col",
      ])}
    >
      <DialogHeader
        className="p-5 pb-0"
        icon={<UserRoundPlusIcon />}
        title={t("user:actions.create._")}
      />
      <DialogBody className="p-5 pt-4">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            autoComplete={"off"}
            className="flex min-h-0 flex-1 flex-col gap-5"
          >
            <DialogFormFields>
              <FormField
                control={form.control}
                name={"username"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("user:form.username._")}</FormLabel>
                    <Field size={"sm"}>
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
                  <FormItem>
                    <FormLabel>{t("user:form.name._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <UserRoundCheckIcon />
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

              <FormField
                control={form.control}
                name={"email"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("user:form.email._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <MailIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          type="email"
                          placeholder={t("user:form.email.placeholder")}
                          value={field.value || ""}
                          onChange={field.onChange}
                        />
                      </FormControl>
                    </Field>
                    <EmailDomainHint whitelist={emailValidation.whitelist} />
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name={"password"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("user:form.password._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <KeyIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          type="password"
                          placeholder={t("user:form.password.placeholder")}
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
                name="permissions"
                render={({ field }) => (
                  <FormItem>
                    <PermissionChecklist
                      value={field.value}
                      onChange={field.onChange}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </DialogFormFields>
            <DialogFormFooter
              dirty={form.formState.isDirty}
              pending={form.formState.isSubmitting}
            >
              <Button
                type="submit"
                variant="solid"
                icon={<CheckIcon />}
                loading={form.formState.isSubmitting}
              >
                {t("user:actions.create._")}
              </Button>
            </DialogFormFooter>
          </form>
        </Form>
      </DialogBody>
    </Card>
  );
}

export { CreateUserDialog };
