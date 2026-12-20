import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckIcon,
  MailIcon,
  MailPlusIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { addEmail } from "@/api/management/users/user_id/emails";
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
import { Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import { EmailDomainHint } from "@/components/widgets/email-domain-hint";
import { useEmailValidation } from "@/hooks/use-email-validation";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";

interface CreateEmailDialogProps {
  userId: number;
  onClose: () => void;
  onSuccess: () => void;
}

export function CreateEmailDialog(props: CreateEmailDialogProps) {
  const { userId, onClose, onSuccess } = props;
  const { t } = useTranslation();
  const emailValidation = useEmailValidation(
    t("user:emails.form.email.message")
  );

  const formSchema = z.object({
    email: emailValidation.schema,
    verified: z.boolean(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onChange",
    defaultValues: {
      email: "",
      verified: false,
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      await addEmail({
        user_id: userId,
        email: values.email,
        verified: values.verified,
      });

      toast.success(
        t("user:emails.actions.create.success", { email: values.email })
      );
      onSuccess();
      onClose();
    } catch (error) {
      if (emailValidation.handleServerError(error, form.setError)) return;
      await notifyApiError(error);
    }
  }

  return (
    <Card className="flex min-h-0 w-full max-w-xl flex-col overflow-hidden rounded-elevated shadow-lg">
      <DialogHeader
        className="p-5 pb-0"
        icon={<MailPlusIcon />}
        title={t("user:emails.actions.create._")}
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
                name={"email"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("user:emails.form.email._")}</FormLabel>
                    <Field size="sm">
                      <FieldIcon>
                        <MailIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          placeholder={t("user:emails.form.email.placeholder")}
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
                name={"verified"}
                render={({ field }) => (
                  <FormItem
                    className={cn([
                      "flex",
                      "flex-row",
                      "items-center",
                      "justify-between",
                      "rounded-lg",
                      "border",
                      "p-4",
                    ])}
                  >
                    <div className={cn(["space-y-1"])}>
                      <FormLabel
                        className={cn(["flex", "items-center", "gap-2"])}
                      >
                        <ShieldCheckIcon className={cn(["size-4"])} />
                        {t("user:emails.form.verified._")}
                      </FormLabel>
                      <p className={cn(["text-muted-foreground", "text-sm"])}>
                        {t("user:emails.form.verified.message")}
                      </p>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(!!checked)}
                      />
                    </FormControl>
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
                {t("user:emails.actions.create._")}
              </Button>
            </DialogFormFooter>
          </form>
        </Form>
      </DialogBody>
    </Card>
  );
}
