import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, KeyRoundIcon, MailCheckIcon, SendIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { sendVerifyEmail, verifyEmail } from "@/api/users/me/emails";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DialogBody,
  DialogFormFields,
  DialogFormFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Field, FieldButton, FieldIcon } from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { TextField } from "@/components/ui/text-field";
import { useEmailVerification } from "@/hooks/use-email-verification";
import { sessionQueryKey } from "@/storages/auth";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";

interface VerifyDialogProps {
  email: string;
  onClose: () => void;
  bump: () => void;
}

export function VerifyDialog({ email, onClose, bump }: VerifyDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const verification = useEmailVerification(email, sendVerifyEmail);

  const schema = z.object({
    code: z
      .string()
      .trim()
      .min(1, { message: t("user:emails.verify_code_required") }),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { code: "" },
  });

  async function handleVerify({ code }: z.infer<typeof schema>) {
    try {
      await verifyEmail({ email, code });
      await queryClient.invalidateQueries({ queryKey: sessionQueryKey });
      toast.success(t("user:emails.actions.verify.success", { email }));
      bump();
      onClose();
    } catch (error) {
      const message = verification.codeErrorMessage(error);
      if (message) {
        form.setError("code", { type: "server", message });
        return;
      }
      await notifyApiError(error);
    }
  }

  return (
    <Card className="flex min-h-0 w-full max-w-xl flex-col overflow-hidden rounded-elevated shadow-lg">
      <DialogHeader
        className="p-5 pb-0"
        icon={<MailCheckIcon />}
        title={t("user:emails.actions.verify._")}
        description={email}
        descriptionClassName="break-all"
      />
      <DialogBody className="p-5 pt-4">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleVerify)}
            className="flex min-h-0 flex-1 flex-col gap-5"
          >
            <DialogFormFields>
              <FormField
                control={form.control}
                name="code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("user:emails.verify_code_label")}</FormLabel>
                    <Field size="sm">
                      <FieldIcon>
                        <KeyRoundIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          autoComplete="one-time-code"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder={t("user:emails.verify_code_placeholder")}
                        />
                      </FormControl>
                      <FieldButton
                        icon={<SendIcon />}
                        className="aspect-auto shrink-0"
                        loading={verification.sending}
                        disabled={
                          verification.coolingDown ||
                          form.formState.isSubmitting
                        }
                        onClick={() => verification.request()}
                      >
                        {verification.sendLabel}
                      </FieldButton>
                    </Field>
                    {verification.feedback && (
                      <FormDescription
                        role="status"
                        className={cn(verification.failed && "text-error")}
                      >
                        {verification.feedback}
                      </FormDescription>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            </DialogFormFields>
            <DialogFormFooter
              confirmDiscard
              dirty={form.formState.isDirty}
              pending={form.formState.isSubmitting || verification.sending}
            >
              <Button
                type="submit"
                variant="solid"
                icon={<CheckIcon />}
                loading={form.formState.isSubmitting}
                disabled={verification.sending}
              >
                {t("user:emails.actions.verify._")}
              </Button>
            </DialogFormFooter>
          </form>
        </Form>
      </DialogBody>
    </Card>
  );
}
