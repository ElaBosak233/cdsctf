import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { HTTPError } from "ky";
import {
  BadgeCheckIcon,
  CheckIcon,
  LockIcon,
  MailIcon,
  TypeIcon,
  UserRoundIcon,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { getIdp, type PendingIdentity, registerWithIdp } from "@/api/idps";
import { Avatar } from "@/components/ui/avatar";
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
import { EmailDomainHint } from "@/components/widgets/email-domain-hint";
import { useEmailValidation } from "@/hooks/use-email-validation";
import { setAuthenticatedUser } from "@/storages/auth";
import { cn } from "@/utils";
import { getApiErrorCode, notifyApiError } from "@/utils/query";
import {
  clearIdpRedirect,
  getIdpRedirect,
  getPostLoginTarget,
  withRedirect,
} from "@/utils/redirect";

function readPendingIdentity(): PendingIdentity | null {
  const raw = sessionStorage.getItem("idp_pending_identity");
  if (!raw) return null;

  try {
    return JSON.parse(raw) as PendingIdentity;
  } catch {
    sessionStorage.removeItem("idp_pending_identity");
    return null;
  }
}

function IdpRegisterForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { idp_id } = useParams();
  const idpId = Number(idp_id);

  const { t } = useTranslation();
  const emailValidation = useEmailValidation(
    t("account:register.form.email.invalid")
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [pending] = useState<PendingIdentity | null>(readPendingIdentity);

  const { data: idp } = useQuery({
    queryKey: ["idp", idpId],
    queryFn: () => getIdp(idpId).then((res) => res.idp),
    enabled: idpId != null,
  });

  const formSchema = z
    .object({
      username: z
        .string()
        .regex(/^[a-z]/, t("account:register.form.username.start_lower"))
        .regex(/^[a-z0-9]*$/, t("account:register.form.username.chars")),
      name: z.string().trim().min(1, t("account:register.form.name.message")),
      email: emailValidation.schema,
      password: z.string().min(6, t("account:register.form.password.min")),
      confirm_password: z.string(),
    })
    .refine((data) => data.password === data.confirm_password, {
      message: t("account:register.form.confirm_password.mismatch"),
      path: ["confirm_password"],
    });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onChange",
    defaultValues: {
      username: pending?.data?.username?.toLowerCase() || "",
      name: pending?.data?.name || "",
      email: pending?.data?.email || "",
    },
  });

  if (!pending || pending.idp_id !== idpId) {
    return (
      <div
        className={cn(["flex", "flex-col", "items-center", "gap-4", "py-8"])}
      >
        <p className={cn(["text-muted-foreground", "text-sm"])}>
          {t("account:idp.register.no_pending")}
        </p>
        <Button
          variant={"solid"}
          level={"info"}
          onClick={() =>
            navigate(
              withRedirect(
                "/account/login",
                getIdpRedirect(searchParams.get("redirect"))
              )
            )
          }
        >
          {t("account:idp.register.go_login")}
        </Button>
      </div>
    );
  }

  const { token } = pending;
  const verifiedEmail =
    pending.email_verified === true
      ? pending.data?.email?.toLowerCase()
      : undefined;

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setLoading(true);
    try {
      const res = await registerWithIdp(idpId, {
        token,
        username: values.username,
        name: values.name,
        email: values.email,
        password: values.password,
      });

      sessionStorage.removeItem("idp_pending_identity");
      const redirect = getIdpRedirect(searchParams.get("redirect"));
      clearIdpRedirect();
      setAuthenticatedUser(res.user);
      toast.success(t("account:idp.register.success"), {
        id: "idp-register-success",
        description: t("account:idp.register.success_desc"),
      });
      navigate(await getPostLoginTarget(res.user, redirect), { replace: true });
    } catch (error) {
      if (emailValidation.handleServerError(error, form.setError)) return;
      if (error instanceof HTTPError) {
        const code = getApiErrorCode(error.data);
        if (
          code === "email_already_exists" ||
          code === "username_already_exists"
        ) {
          form.setError(
            code === "email_already_exists" ? "email" : "username",
            { type: "server", message: t(`account:errors.${code}`) },
            { shouldFocus: true }
          );
          return;
        }
        if (
          code === "invalid_or_expired_token" ||
          code === "idp_pending_mismatch"
        ) {
          const redirect = getIdpRedirect(searchParams.get("redirect"));
          sessionStorage.removeItem("idp_pending_identity");
          clearIdpRedirect();
          toast.error(t("account:idp.register.failed"), {
            id: "idp-register-error",
            description: t("account:idp.register.expired"),
          });
          navigate(withRedirect("/account/login", redirect), { replace: true });
          return;
        }
      }

      await notifyApiError(error, {
        id: "idp-register-error",
        title: t("account:idp.register.failed"),
      });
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
        {idp && (
          <div
            className={cn(["flex", "items-center", "justify-center", "gap-3"])}
          >
            <Avatar
              square
              className={cn(["size-12", "bg-transparent"])}
              src={idp.avatar_hash && `/api/media?hash=${idp.avatar_hash}`}
              fallback={idp.name?.charAt(0)}
            />
            <span
              className={cn([
                "text-lg",
                "font-medium",
                "text-muted-foreground",
              ])}
            >
              {idp.name}
            </span>
          </div>
        )}
        <div className={cn("space-y-3", "flex-1")}>
          <div className={cn(["flex", "gap-3", "items-start"])}>
            <FormField
              control={form.control}
              name={"username"}
              render={({ field }) => (
                <FormItem className="min-w-0 flex-1">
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
                <FormItem className="min-w-0 flex-1">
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
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <FormLabel>{t("account:register.form.email._")}</FormLabel>
                  {verifiedEmail && (
                    <span
                      role="status"
                      className="text-muted-foreground text-xs"
                    >
                      {field.value.toLowerCase() === verifiedEmail ? (
                        <span className="inline-flex items-center gap-1">
                          <BadgeCheckIcon className="size-4 text-success" />
                          {t("account:idp.register.verified_email")}
                        </span>
                      ) : (
                        t("account:idp.register.changed_email")
                      )}
                    </span>
                  )}
                </div>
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
          {t("account:idp.register.submit")}
        </Button>
      </form>
    </Form>
  );
}

export { IdpRegisterForm };
