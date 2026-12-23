import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon, IdCardIcon, TypeIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { createAdminIdp } from "@/api/management/idps";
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
import type { IdpView } from "@/models/idp";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";

import defaultScript from "../idp_id/_blocks/examples/default.lua?raw";

interface CreateDialogProps {
  onCreated: (idp: IdpView) => void;
}

function CreateDialog(props: CreateDialogProps) {
  const { onCreated } = props;
  const { t } = useTranslation();

  const formSchema = z.object({
    name: z.string().min(1, {
      message: t("admin:idp.form.name.message"),
    }),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      const res = await createAdminIdp({
        name: values.name,
        enabled: false,
        portal: null,
        script: defaultScript,
      });
      toast.success(
        t("admin:idp.actions.create.success", { name: res.idp?.name })
      );
      onCreated(res.idp);
    } catch (error) {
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
        icon={<IdCardIcon />}
        title={t("admin:idp.actions.create._")}
      />
      <DialogBody className="p-5 pt-4">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            autoComplete="off"
            className="flex min-h-0 flex-1 flex-col gap-5"
          >
            <DialogFormFields>
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("admin:idp.form.name._")}</FormLabel>
                    <Field size="sm">
                      <FieldIcon>
                        <TypeIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          placeholder={t("admin:idp.form.name.placeholder")}
                          value={field.value || ""}
                          onChange={field.onChange}
                        />
                      </FormControl>
                    </Field>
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
                variant="solid"
                icon={<CheckIcon />}
                loading={form.formState.isSubmitting}
                type="submit"
              >
                {t("admin:idp.actions.create._")}
              </Button>
            </DialogFormFooter>
          </form>
        </Form>
      </DialogBody>
    </Card>
  );
}

export { CreateDialog };
