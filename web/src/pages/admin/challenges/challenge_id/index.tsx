import { zodResolver } from "@hookform/resolvers/zod";
import {
  BoxIcon,
  ContainerIcon,
  FolderIcon,
  LibraryIcon,
  PencilLineIcon,
  ShipWheelIcon,
  TagIcon,
  TypeIcon,
} from "lucide-react";
import { useId } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { updateChallenge } from "@/api/management/challenges/challenge_id";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { FormActions } from "@/components/ui/form-actions";
import {
  hasPendingImageUpload,
  MarkdownEditor,
} from "@/components/ui/markdown-editor";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TagsField } from "@/components/ui/tags-field";
import { TextField } from "@/components/ui/text-field";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { ChallengeDetail } from "@/models/challenge";
import { cn } from "@/utils";
import { categories } from "@/utils/category";
import { notifyApiError } from "@/utils/query";
import { useChallengeEditor } from "./context";

function toFormValues(challenge: ChallengeDetail) {
  return {
    title: challenge.title,
    category: challenge.category,
    description: challenge.description ?? "",
    tags: challenge.tags ?? [],
    tagInput: "",
    has_attachment: challenge.has_attachment,
    has_instance: challenge.has_instance,
    has_writeup: challenge.has_writeup,
  };
}

export default function Index() {
  const { t } = useTranslation();

  const { challenge, saved } = useChallengeEditor();
  const editorLabelId = useId();

  const formSchema = z.object({
    title: z.string().trim().min(1, t("challenge:form.title.message")),
    category: z.number({
      message: t("challenge:form.category.message"),
    }),
    tags: z.array(z.string()),
    tagInput: z.string(),
    description: z.string({
      message: t("challenge:form.description.message"),
    }),
    has_attachment: z.boolean({}),
    has_writeup: z.boolean({}),
    has_instance: z.boolean({}),
  });

  const snapshot = toFormValues(challenge);
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: snapshot,
  });
  const { dirty, ready, discard, commit, conflict, resetKey } = useFormDraft(
    form,
    snapshot,
    challenge.id
  );

  const { isSubmitting: pending, dirtyFields } = form.formState;
  const tagInput = form.watch("tagInput");
  const uploading = hasPendingImageUpload(form.watch("description"));

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (
      !ready ||
      !dirty ||
      pending ||
      hasPendingImageUpload(values.description)
    )
      return;
    try {
      const { tagInput, tags, ...fields } = values;
      const tag = tagInput.trim();
      const res = await updateChallenge({
        id: challenge.id,
        title: dirtyFields.title ? fields.title : undefined,
        category: dirtyFields.category ? fields.category : undefined,
        description: dirtyFields.description ? fields.description : undefined,
        has_attachment: dirtyFields.has_attachment
          ? fields.has_attachment
          : undefined,
        has_instance: dirtyFields.has_instance
          ? fields.has_instance
          : undefined,
        has_writeup: dirtyFields.has_writeup ? fields.has_writeup : undefined,
        tags:
          tag && !tags.includes(tag)
            ? [...tags, tag]
            : dirtyFields.tags
              ? tags
              : undefined,
      });
      commit(toFormValues(res.challenge));
      saved(res.challenge);
      toast.success(
        t("challenge:actions.update.success", {
          title: res?.challenge?.title,
        })
      );
    } catch (error) {
      await notifyApiError(error);
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        autoComplete={"off"}
        className={cn(["flex", "flex-col", "flex-1", "gap-8"])}
      >
        <div
          className="flex min-w-0 flex-1 flex-col gap-8"
          inert={!ready || pending}
        >
          <div className={cn(["flex", "flex-col", "gap-5", "sm:flex-row"])}>
            <FormField
              control={form.control}
              name={"title"}
              render={({ field }) => (
                <FormItem className={cn(["w-full", "sm:w-3/4"])}>
                  <FormLabel>{t("challenge:form.title._")}</FormLabel>
                  <Field>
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
                <FormItem className={cn(["w-full", "sm:w-1/4"])}>
                  <FormLabel>{t("challenge:form.category._")}</FormLabel>
                  <Field>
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
          </div>
          <FormField
            control={form.control}
            name={"tags"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel optional>{t("challenge:form.tags._")}</FormLabel>
                <Field autoHeight>
                  <FieldIcon>
                    <TagIcon />
                  </FieldIcon>
                  <FormControl>
                    <TagsField
                      commitOnBlur
                      value={field.value}
                      onValueChange={field.onChange}
                      inputValue={tagInput}
                      onInputValueChange={(value) =>
                        form.setValue("tagInput", value, { shouldDirty: true })
                      }
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className={cn(["flex", "flex-col", "gap-5", "sm:flex-row"])}>
            <FormField
              control={form.control}
              name={"has_attachment"}
              render={({ field }) => (
                <FormItem className={cn(["w-full", "sm:w-1/3"])}>
                  <FormLabel>{t("challenge:form.has_attachment._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <FolderIcon />
                    </FieldIcon>
                    <Select
                      {...field}
                      onValueChange={(value) => {
                        field.onChange(value === "true");
                      }}
                      value={String(field.value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="true">
                          {t("challenge:form.has_attachment.true")}
                        </SelectItem>
                        <SelectItem value="false">
                          {t("challenge:form.has_attachment.false")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name={"has_instance"}
              render={({ field }) => (
                <FormItem className={cn(["w-full", "sm:w-1/3"])}>
                  <FormLabel>{t("challenge:form.has_instance._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <ContainerIcon />
                    </FieldIcon>
                    <Select
                      {...field}
                      onValueChange={(value) => {
                        field.onChange(value === "true");
                      }}
                      value={String(field.value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="true">
                          <span
                            className={cn(["flex", "gap-2", "items-center"])}
                          >
                            <ShipWheelIcon />
                            {t("challenge:form.has_instance.true")}
                          </span>
                        </SelectItem>
                        <SelectItem value="false">
                          <span
                            className={cn(["flex", "gap-2", "items-center"])}
                          >
                            <BoxIcon />
                            {t("challenge:form.has_instance.false")}
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name={"has_writeup"}
              render={({ field }) => (
                <FormItem className={cn(["w-full", "sm:w-1/3"])}>
                  <FormLabel>{t("challenge:form.has_writeup._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <PencilLineIcon />
                    </FieldIcon>
                    <Select
                      {...field}
                      onValueChange={(value) => {
                        field.onChange(value === "true");
                      }}
                      value={String(field.value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="true">
                          {t("challenge:form.has_writeup.true")}
                        </SelectItem>
                        <SelectItem value="false">
                          {t("challenge:form.has_writeup.false")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name={"description"}
            render={({ field }) => (
              <FormItem className={cn(["flex-1", "flex", "flex-col"])}>
                <FormLabel optional id={editorLabelId}>
                  {t("challenge:form.description._")}
                </FormLabel>
                <FormControl>
                  <MarkdownEditor
                    key={resetKey}
                    {...field}
                    aria-labelledby={editorLabelId}
                    placeholder={t("challenge:form.description.placeholder")}
                    className={cn(["h-full", "min-h-64"])}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormActions
          dirty={dirty}
          pending={pending}
          conflict={conflict}
          disabled={!ready || uploading}
          onDiscard={discard}
          confirmDiscard={!!dirtyFields.description}
        />
      </form>
    </Form>
  );
}
