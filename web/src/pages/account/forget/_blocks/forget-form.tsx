import { zodResolver } from "@hookform/resolvers/zod";
import { HTTPError } from "ky";
import {
  CheckIcon,
  KeyRoundIcon,
  LockIcon,
  MailIcon,
  SendIcon,
} from "lucide-react";
import { useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { forget, sendForgetEmail } from "@/api/users/forget";
import { Button } from "@/components/ui/button";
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
import { Captcha, type CaptchaRef } from "@/components/widgets/captcha";
import { useEmailVerification } from "@/hooks/use-email-verification";
import { useConfigStore } from "@/storages/config";
import { getApiErrorCode, notifyApiError } from "@/utils/query";

async function requestResetCode(request: { email: string }) {
  await sendForgetEmail(request);
  // The reset endpoint returns {} and sets a 60s cooldown only on success.
  return { retry_after_seconds: 60 };
}

function ForgetForm() {
  const configStore = useConfigStore();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const captchaRef = useRef<CaptchaRef>(null);
  const requesting = useRef(false);

  // Account recovery must also accept existing addresses outside the registration whitelist.
  const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .min(1, t("account:forget.form.email.message"))
    .pipe(z.email(t("common:errors.invalid_email")));
  const formSchema = z.object({
    email: emailSchema,
    code: z.string().trim().min(1, t("account:forget.form.code.message")),
    password: z
      .string()
      .min(1, t("account:forget.form.password.message"))
      .min(6, t("user:change_password.form.new_password.messages.min")),
    captcha: z
      .object({
        id: z.string().optional(),
        content: z.string().optional(),
      })
      .refine(({ content }) => !!content, t("common:validation.required"))
      .nullish(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: "", code: "", password: "" },
    mode: "onChange",
  });
  const email = useWatch({ control: form.control, name: "email" });
  const verification = useEmailVerification(email, requestResetCode);
  const submitting = form.formState.isSubmitting;
  const canSend =
    !submitting &&
    !verification.sending &&
    !verification.coolingDown &&
    emailSchema.safeParse(email).success;

  function handleEmailError(error: unknown) {
    if (
      error instanceof HTTPError &&
      getApiErrorCode(error.data) === "email_not_verified"
    ) {
      form.setError("email", {
        type: "server",
        message: t("account:errors.email_not_verified"),
      });
      return true;
    }
    return false;
  }

  async function requestCode() {
    if (!canSend || requesting.current) return;
    requesting.current = true;
    try {
      form.clearErrors("email");
      const sent = await verification.request((error) => {
        if (!handleEmailError(error)) void notifyApiError(error);
        return true;
      });
      if (sent) {
        form.resetField("code");
        form.setFocus("code");
      }
    } finally {
      requesting.current = false;
    }
  }

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (submitting || requesting.current) return;
    try {
      await forget(values);
      toast.success(t("account:forget.toast.success._"), {
        description: t("account:forget.toast.success.desc"),
      });
      navigate("/account/login");
    } catch (error) {
      if (handleEmailError(error)) return;
      const message = verification.codeErrorMessage(error);
      if (message) {
        form.setError("code", { type: "server", message });
        return;
      }
      await notifyApiError(error);
    } finally {
      captchaRef.current?.refresh();
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        autoComplete="off"
        className="flex h-full flex-col gap-8"
      >
        <div className="flex-1 space-y-3" inert={submitting}>
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("account:forget.form.email._")}</FormLabel>
                <Field disabled={verification.sending}>
                  <FieldIcon>
                    <MailIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder={t("account:forget.form.email._")}
                      onChange={(event) => {
                        if (
                          event.target.value.trim().toLowerCase() !==
                          field.value.trim().toLowerCase()
                        ) {
                          form.resetField("code");
                        }
                        field.onChange(event);
                      }}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="code"
            render={({ field }) => (
              <FormItem className="@container">
                <FormLabel>{t("account:forget.form.code._")}</FormLabel>
                <Field className="@max-sm:flex-wrap @max-sm:gap-y-2">
                  <FieldIcon>
                    <KeyRoundIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      readOnly={verification.sending}
                      autoComplete="one-time-code"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder={t("user:emails.verify_code_placeholder")}
                      className="@max-sm:rounded-r-md! @max-sm:border-r!"
                    />
                  </FormControl>
                  <FieldButton
                    icon={<SendIcon />}
                    onClick={requestCode}
                    className="aspect-auto shrink-0 @max-sm:w-full @max-sm:rounded-l-md"
                    loading={verification.sending}
                    disabled={!canSend}
                  >
                    {verification.sendLabel}
                  </FieldButton>
                </Field>
                {verification.feedback && (
                  <FormDescription role="status">
                    {verification.feedback}
                  </FormDescription>
                )}
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("account:forget.form.password._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <LockIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      placeholder={t("account:forget.form.password._")}
                      type="password"
                      autoComplete="new-password"
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          {configStore?.config?.captcha?.provider !== "none" && (
            <FormField
              control={form.control}
              name="captcha"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("account:forget.form.captcha._")}</FormLabel>
                  <Captcha ref={captchaRef} onChange={field.onChange} />
                  {form.formState.isSubmitted && <FormMessage />}
                </FormItem>
              )}
            />
          )}
        </div>
        <Button
          variant="solid"
          level="info"
          type="submit"
          size="lg"
          className="w-full"
          icon={<CheckIcon />}
          loading={submitting}
          disabled={verification.sending}
        >
          {t("account:forget.form.submit")}
        </Button>
      </form>
    </Form>
  );
}

export { ForgetForm };
