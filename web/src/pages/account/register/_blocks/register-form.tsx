import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckIcon,
  LockIcon,
  MailIcon,
  TypeIcon,
  UserRoundIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { register } from "@/api/users";
import { Button } from "@/components/ui/button";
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
import { Captcha, type CaptchaRef } from "@/components/widgets/captcha";
import { EmailDomainHint } from "@/components/widgets/email-domain-hint";
import { useEmailValidation } from "@/hooks/use-email-validation";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { getSafeRedirect, withRedirect } from "@/utils/redirect";

function RegisterForm() {
  const configStore = useConfigStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const emailValidation = useEmailValidation(
    t("account:register.form.email.invalid")
  );

  const captchaRef = useRef<CaptchaRef>(null);

  const [loading, setLoading] = useState<boolean>(false);

  const formSchema = z
    .object({
      username: z
        .string({
          message: t("account:register.form.username.message"),
        })
        .regex(/^[a-z]/, t("account:register.form.username.start_lower"))
        .regex(/^[a-z0-9]*$/, t("account:register.form.username.chars")),
      name: z
        .string({
          message: t("account:register.form.name.message"),
        })
        .trim()
        .min(1, t("account:register.form.name.message")),
      email: emailValidation.schema,
      password: z
        .string({
          message: t("account:register.form.password.message"),
        })
        .min(6, t("account:register.form.password.min")),
      confirm_password: z.string({
        message: t("account:register.form.confirm_password.message"),
      }),
      captcha: z
        .object({
          id: z.string(),
          content: z.string(),
        })
        .optional(),
    })
    .refine((data) => data.password === data.confirm_password, {
      message: t("account:register.form.confirm_password.mismatch"),
      path: ["confirm_password"],
    });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onChange",
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setLoading(true);
    try {
      await register({
        ...values,
      });

      toast.success(t("account:register.toast.success._"), {
        id: "register-success",
        description: t("account:register.toast.success.desc"),
      });
      navigate(
        withRedirect(
          "/account/login",
          getSafeRedirect(searchParams.get("redirect"))
        )
      );
    } catch (error) {
      if (emailValidation.handleServerError(error, form.setError)) return;
      await notifyApiError(error, {
        id: "register-error",
        title: t("account:register.toast.failure._"),
      });

      captchaRef.current?.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        autoComplete={"off"}
        className={cn(["flex", "flex-col", "h-full", "gap-8"])}
      >
        <div className={cn("space-y-3", "flex-1")}>
          <div className={cn(["flex", "gap-3", "items-center"])}>
            <FormField
              control={form.control}
              name={"username"}
              render={({ field }) => (
                <FormItem className={cn(["flex-1"])}>
                  <FormLabel>{t("account:register.form.username._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <UserRoundIcon />
                    </FieldIcon>
                    <FormControl>
                      <TextField
                        {...field}
                        placeholder={t("account:register.form.username._")}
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
                <FormItem className={cn(["flex-1"])}>
                  <FormLabel>{t("account:register.form.name._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <TypeIcon />
                    </FieldIcon>
                    <FormControl>
                      <TextField
                        {...field}
                        placeholder={t("account:register.form.name._")}
                      />
                    </FormControl>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name={"email"}
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("account:register.form.email._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <MailIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      placeholder={t("account:register.form.email._")}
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
                <FormLabel>{t("account:register.form.password._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <LockIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      type={"password"}
                      {...field}
                      placeholder={t("account:register.form.password._")}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name={"confirm_password"}
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  {t("account:register.form.confirm_password._")}
                </FormLabel>
                <Field>
                  <FieldIcon>
                    <LockIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      type={"password"}
                      {...field}
                      placeholder={t(
                        "account:register.form.confirm_password._"
                      )}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          {configStore?.config?.captcha?.provider !== "none" && (
            <FormField
              name={"captcha"}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("account:register.form.captcha._")}</FormLabel>
                  <Captcha ref={captchaRef} onChange={field.onChange} />
                </FormItem>
              )}
            />
          )}
        </div>
        <Button
          variant={"solid"}
          level={"info"}
          type={"submit"}
          size={"lg"}
          className={cn(["w-full"])}
          icon={<CheckIcon />}
          loading={loading}
        >
          {t("account:register.submit")}
        </Button>
      </form>
    </Form>
  );
}

export { RegisterForm };
