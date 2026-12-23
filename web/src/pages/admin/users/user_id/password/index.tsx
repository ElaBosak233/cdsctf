import { zodResolver } from "@hookform/resolvers/zod";
import { LockIcon, SaveIcon } from "lucide-react";
import { useContext, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { updateUser } from "@/api/management/users/user_id";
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
import { FormFooter } from "@/components/ui/form-actions";
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { TextField } from "@/components/ui/text-field";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { Context } from "../context";

export default function Index() {
  const { t } = useTranslation();

  const { user } = useContext(Context);
  const [loading, setLoading] = useState<boolean>(false);

  const formSchema = z
    .object({
      new_password: z
        .string({
          message: t("user:change_password.form.new_password.messages._"),
        })
        .min(6, t("user:change_password.form.new_password.messages.min")),
      confirm_password: z.string({
        message: t("user:change_password.form.confirm_password.messages._"),
      }),
    })
    .refine((data) => data.new_password === data.confirm_password, {
      message: t("user:change_password.form.confirm_password.messages.match"),
      path: ["confirm_password"],
    });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      new_password: "",
      confirm_password: "",
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!user) return;

    setLoading(true);
    try {
      await updateUser({ id: user.id!, password: values.new_password });
      toast.success(
        t("user:change_password.actions.update.success", {
          username: user.username,
        })
      );
      form.reset();
    } catch (error) {
      await notifyApiError(error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={cn(["flex", "flex-col", "flex-1", "gap-5"])}>
      <PageTitle as="h2" icon={<LockIcon />}>
        {t("user:edit.password")}
      </PageTitle>
      <Separator />
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          autoComplete={"off"}
          className={cn(["flex", "flex-col", "flex-1", "gap-8"])}
        >
          <FormField
            control={form.control}
            name={"new_password"}
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  {t("user:change_password.form.new_password._")}
                </FormLabel>
                <Field>
                  <FieldIcon>
                    <LockIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      type={"password"}
                      placeholder={t(
                        "user:change_password.form.new_password.placeholder"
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
            name={"confirm_password"}
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  {t("user:change_password.form.confirm_password._")}
                </FormLabel>
                <Field>
                  <FieldIcon>
                    <LockIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      type={"password"}
                      placeholder={t(
                        "user:change_password.form.confirm_password.placeholder"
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

          <FormFooter className="mt-auto">
            <Button
              size={"lg"}
              type={"submit"}
              variant={"solid"}
              icon={<SaveIcon />}
              loading={loading}
            >
              {t("user:change_password.actions.update._")}
            </Button>
          </FormFooter>
        </form>
      </Form>
    </div>
  );
}
