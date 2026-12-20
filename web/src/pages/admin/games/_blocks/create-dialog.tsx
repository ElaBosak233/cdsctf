import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarIcon, CheckIcon, FlagIcon, TypeIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { createGame } from "@/api/management/games";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateTimePicker } from "@/components/ui/datetime-picker";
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
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";

interface CreateDialogProps {
  onClose: () => void;
}

function CreateDialog(props: CreateDialogProps) {
  const { onClose } = props;
  const { t } = useTranslation();

  const sharedStore = useSharedStore();
  const formSchema = z.object({
    title: z.string().trim().min(1, t("game:form.title.message")),
    started_at: z.date({
      message: t("game:form.started_at.message"),
    }),
    ended_at: z.date({
      message: t("game:form.ended_at.message"),
    }),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: "", started_at: undefined, ended_at: undefined },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      const res = await createGame({
        ...values,
        description: "",
        writeup_required: false,
        public: false,
        started_at: values.started_at.toISOString(),
        ended_at: values.ended_at.toISOString(),
      });
      toast.success(
        t("game:actions.create.success", { title: res?.game?.title })
      );
      sharedStore.setRefresh();
      onClose();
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
        icon={<FlagIcon />}
        title={t("game:actions.create._")}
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
                name={"title"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("game:form.title._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <TypeIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          placeholder={t("game:form.title.placeholder")}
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
                name={"started_at"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("game:form.started_at._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <CalendarIcon />
                      </FieldIcon>
                      <FormControl>
                        <DateTimePicker
                          {...field}
                          clearable
                          placeholder={t("game:form.started_at.placeholder")}
                        />
                      </FormControl>
                    </Field>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name={"ended_at"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("game:form.ended_at._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <CalendarIcon />
                      </FieldIcon>
                      <FormControl>
                        <DateTimePicker
                          {...field}
                          clearable
                          placeholder={t("game:form.ended_at.placeholder")}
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
                type="submit"
                variant="solid"
                icon={<CheckIcon />}
                loading={form.formState.isSubmitting}
              >
                {t("game:actions.create._")}
              </Button>
            </DialogFormFooter>
          </form>
        </Form>
      </DialogBody>
    </Card>
  );
}

export { CreateDialog };
