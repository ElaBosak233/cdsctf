import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon, LibraryIcon, TypeIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { createChallenge } from "@/api/management/challenges";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { categories } from "@/utils/category";
import { notifyApiError } from "@/utils/query";

interface CreateDialogProps {
  onClose: () => void;
}

function CreateDialog(props: CreateDialogProps) {
  const { onClose } = props;
  const { t } = useTranslation();

  const sharedStore = useSharedStore();

  const formSchema = z.object({
    title: z.string().trim().min(1, t("challenge:form.title.message")),
    category: z.number({
      message: t("challenge:form.category.message"),
    }),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      category: 1,
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      const res = await createChallenge({
        ...values,
        description: "",
        has_instance: false,
        public: false,
        has_attachment: false,
      });
      toast.success(
        t("challenge:actions.create.success", { title: res.challenge?.title })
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
        icon={<LibraryIcon />}
        title={t("challenge:actions.create._")}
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
                    <FormLabel>{t("challenge:form.title._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <TypeIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          placeholder={t("challenge:form.title.placeholder")}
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
                name={"category"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("challenge:form.category._")}</FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <LibraryIcon />
                      </FieldIcon>
                      <Select
                        {...field}
                        onValueChange={(value) => {
                          field.onChange(Number(value));
                        }}
                        value={String(field.value)}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {categories?.map((category) => {
                            const Icon = category.icon!;
                            return (
                              <SelectItem
                                key={category.id}
                                value={String(category.id)}
                              >
                                <span
                                  className={cn([
                                    "flex",
                                    "gap-2",
                                    "items-center",
                                  ])}
                                >
                                  <Icon />
                                  {category.name?.toUpperCase()}
                                </span>
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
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
                {t("challenge:actions.create._")}
              </Button>
            </DialogFormFooter>
          </form>
        </Form>
      </DialogBody>
    </Card>
  );
}

export { CreateDialog };
