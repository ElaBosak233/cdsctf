import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  ClockAlertIcon,
  ClockFadingIcon,
  ClockIcon,
  FileCheck2Icon,
  LockOpenIcon,
  TypeIcon,
  UsersRoundIcon,
} from "lucide-react";
import { useContext, useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { updateGame } from "@/api/management/games/game_id";
import { deleteGameIcon } from "@/api/management/games/game_id/icon";
import { deleteGamePoster } from "@/api/management/games/game_id/poster";
import { DateTimePicker } from "@/components/ui/datetime-picker";
import { Editor } from "@/components/ui/editor";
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
import { NumberField } from "@/components/ui/number-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { AvatarField } from "@/components/widgets/avatar-field";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { GameDetail } from "@/models/game";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError, parseRouteNumericId } from "@/utils/query";
import { parseTimestamp } from "@/utils/time";
import { Context, gameKey } from "./context";

// Poster, icon, pause and blackout are independent of this save operation.
function gameFields(game: GameDetail) {
  return {
    title: game.title,
    sketch: game.sketch ?? "",
    description: game.description ?? "",
    public: game.public,
    writeup_required: game.writeup_required,
    member_limit_min: game.member_limit_min,
    member_limit_max: game.member_limit_max,
    started_at: parseTimestamp(game.started_at)!,
    frozen_at: parseTimestamp(game.frozen_at)!,
    ended_at: parseTimestamp(game.ended_at)!,
  };
}

export default function Index() {
  const { t } = useTranslation();

  const { game_id } = useParams<{ game_id: string }>();
  const routeGameId = parseRouteNumericId(game_id);
  const { game: current } = useContext(Context);
  const game = current?.id === routeGameId ? current : undefined;
  const sharedStore = useSharedStore();
  const client = useQueryClient();

  const resolvedGameId = game?.id;

  const sketchLabelId = useId();
  const descriptionLabelId = useId();
  const [pendingImage, setPendingImage] = useState<"poster" | "icon">();

  const formSchema = z.object({
    title: z.string().trim().min(1, t("game:form.title.message")),
    sketch: z.string(),
    description: z.string(),
    public: z.boolean(),
    writeup_required: z.boolean(),
    member_limit_min: z.number({
      message: t("game:form.member_limit_min.message"),
    }),
    member_limit_max: z.number({
      message: t("game:form.member_limit_max.message"),
    }),
    started_at: z.date({
      message: t("game:form.started_at.message"),
    }),
    frozen_at: z.date({
      message: t("game:form.frozen_at.message"),
    }),
    ended_at: z.date({
      message: t("game:form.ended_at.message"),
    }),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
  });
  const { ready, dirty, discard, commit, conflict, resetKey } = useFormDraft(
    form,
    game && gameFields(game),
    routeGameId
  );
  const { isSubmitting, dirtyFields } = form.formState;
  const uploading = hasPendingImageUpload(form.watch("description") ?? "");

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (
      resolvedGameId == null ||
      !dirty ||
      isSubmitting ||
      uploading ||
      pendingImage
    )
      return;
    try {
      const res = await updateGame({
        id: resolvedGameId,
        title: dirtyFields.title ? values.title : undefined,
        sketch: dirtyFields.sketch ? values.sketch : undefined,
        description: dirtyFields.description ? values.description : undefined,
        public: dirtyFields.public ? values.public : undefined,
        writeup_required: dirtyFields.writeup_required
          ? values.writeup_required
          : undefined,
        member_limit_min: dirtyFields.member_limit_min
          ? values.member_limit_min
          : undefined,
        member_limit_max: dirtyFields.member_limit_max
          ? values.member_limit_max
          : undefined,
        started_at: dirtyFields.started_at
          ? values.started_at.toISOString()
          : undefined,
        frozen_at: dirtyFields.frozen_at
          ? values.frozen_at.toISOString()
          : undefined,
        ended_at: dirtyFields.ended_at
          ? values.ended_at.toISOString()
          : undefined,
      });
      commit(gameFields(res.game));
      client.setQueryData(gameKey(res.game.id), res.game);
      sharedStore.setRefresh();
      toast.success(
        t("game:actions.update.success", { title: res?.game?.title })
      );
    } catch (error) {
      await notifyApiError(error);
    }
  }

  async function uploadImage(kind: "poster" | "icon", file: File) {
    if (resolvedGameId == null || pendingImage) return;
    const limit = kind === "poster" ? 3 : 5;
    const key = `game:form.${kind}_upload`;
    if (file.size > limit * 1024 * 1024) {
      toast.error(t(`${key}.size_error.title`), {
        description: t(`${key}.size_error.description`),
      });
      return;
    }
    setPendingImage(kind);
    const id = `game-${kind}-upload`;
    toast.loading(t(`${key}.progress`, { percent: "0" }), { id });
    try {
      await uploadFile(
        `/api/management/games/${resolvedGameId}/${kind}`,
        [file],
        ({ percent }) => {
          toast.loading(t(`${key}.progress`, { percent: percent.toFixed(0) }), {
            id,
          });
        }
      );
      toast.success(t(`${key}.success`), { id });
      await client.invalidateQueries({ queryKey: gameKey(resolvedGameId) });
    } catch (error) {
      await notifyApiError(error, { id, title: t(`${key}.error`) });
    } finally {
      setPendingImage(undefined);
    }
  }

  async function deleteImage(kind: "poster" | "icon") {
    if (resolvedGameId == null || pendingImage) return;
    setPendingImage(kind);
    try {
      const remove = kind === "poster" ? deleteGamePoster : deleteGameIcon;
      await remove({ game_id: resolvedGameId });
      toast.success(t(`game:form.${kind}_delete.success`));
      await client.invalidateQueries({ queryKey: gameKey(resolvedGameId) });
    } finally {
      setPendingImage(undefined);
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        inert={!ready || isSubmitting}
        autoComplete={"off"}
        className={cn([
          "flex",
          "flex-col",
          "flex-1",
          "min-w-0",
          "w-full",
          "gap-6",
          "sm:gap-8",
          "p-8",
        ])}
      >
        <div
          className={cn([
            "flex",
            "flex-col",
            "gap-6",
            "xl:flex-row",
            "xl:gap-8",
            "xl:items-center",
          ])}
        >
          <div
            className={cn([
              "flex",
              "flex-col",
              "flex-1",
              "min-w-0",
              "gap-6",
              "sm:gap-8",
              "w-full",
            ])}
          >
            <FormField
              control={form.control}
              name={"title"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>{t("game:form.title._")}</FormLabel>
                  <Field>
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
              name={"sketch"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel optional id={sketchLabelId}>
                    {t("game:form.sketch._")}
                  </FormLabel>
                  <FormControl>
                    <Editor
                      key={resetKey}
                      aria-labelledby={sketchLabelId}
                      {...field}
                      placeholder={t("game:form.sketch.placeholder")}
                      value={field.value || ""}
                      className={cn(["h-32"])}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <div
            className={cn([
              "grid",
              "w-full",
              "grid-cols-[minmax(0,16fr)_minmax(7.75rem,9fr)]",
              "gap-x-3",
              "sm:gap-x-6",
              "sm:w-112",
              "sm:self-center",
              "xl:self-auto",
              "xl:gap-x-8",
              "shrink-0",
            ])}
          >
            <AvatarField
              label={t("game:form.poster")}
              className="w-full"
              square
              aspect="video"
              avatarClassName="my-auto w-full rounded-lg"
              src={game?.poster_hash && `/api/media?hash=${game.poster_hash}`}
              pending={pendingImage === "poster"}
              disabled={!!pendingImage}
              onUpload={(file) => uploadImage("poster", file)}
              onDelete={() => deleteImage("poster")}
            />
            <AvatarField
              label={t("game:form.icon")}
              className="w-full"
              square
              fit="contain"
              avatarClassName="w-full rounded-lg p-5"
              src={game?.icon_hash && `/api/media?hash=${game.icon_hash}`}
              pending={pendingImage === "icon"}
              disabled={!!pendingImage}
              onUpload={(file) => uploadImage("icon", file)}
              onDelete={() => deleteImage("icon")}
            />
          </div>
        </div>
        <div
          className={cn([
            "grid",
            "grid-cols-1",
            "sm:grid-cols-2",
            "xl:grid-cols-4",
            "gap-5",
          ])}
        >
          <FormField
            control={form.control}
            name={"public"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("game:form.public._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <LockOpenIcon />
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
                        {t("game:form.public.true")}
                      </SelectItem>
                      <SelectItem value="false">
                        {t("game:form.public.false")}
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
            name={"writeup_required"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("game:form.writeup_required._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <FileCheck2Icon />
                  </FieldIcon>
                  <Select
                    {...field}
                    onValueChange={(value) => field.onChange(value === "true")}
                    value={String(field.value)}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="true">
                        {t("game:form.writeup_required.true")}
                      </SelectItem>
                      <SelectItem value="false">
                        {t("game:form.writeup_required.false")}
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
            name={"member_limit_min"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("game:form.member_limit_min._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <UsersRoundIcon />
                  </FieldIcon>
                  <FormControl>
                    <NumberField
                      placeholder={t("game:form.member_limit_min.placeholder")}
                      value={field.value}
                      onValueChange={(value) => field.onChange(value)}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name={"member_limit_max"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("game:form.member_limit_max._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <UsersRoundIcon />
                  </FieldIcon>
                  <FormControl>
                    <NumberField
                      placeholder={t("game:form.member_limit_max.placeholder")}
                      value={field.value}
                      onValueChange={(value) => field.onChange(value)}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <div
          className={cn([
            "grid",
            "grid-cols-1",
            "md:grid-cols-2",
            "xl:grid-cols-3",
            "gap-5",
          ])}
        >
          <FormField
            control={form.control}
            name={"started_at"}
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("game:form.started_at._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <ClockIcon />
                  </FieldIcon>
                  <FormControl>
                    <DateTimePicker
                      {...field}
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
            name={"frozen_at"}
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("game:form.frozen_at._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <ClockFadingIcon />
                  </FieldIcon>
                  <FormControl>
                    <DateTimePicker
                      {...field}
                      placeholder={t("game:form.frozen_at.placeholder")}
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
                <Field>
                  <FieldIcon>
                    <ClockAlertIcon />
                  </FieldIcon>
                  <FormControl>
                    <DateTimePicker
                      {...field}
                      placeholder={t("game:form.ended_at.placeholder")}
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
          name={"description"}
          render={({ field }) => (
            <FormItem className={cn(["flex-1", "flex", "flex-col"])}>
              <FormLabel optional id={descriptionLabelId}>
                {t("game:form.description._")}
              </FormLabel>
              <FormControl>
                <MarkdownEditor
                  toolbarClassName="flex-wrap"
                  key={resetKey}
                  aria-labelledby={descriptionLabelId}
                  {...field}
                  placeholder={t("game:form.description.placeholder")}
                  value={field.value || ""}
                  className={cn([
                    "h-full",
                    "min-h-80",
                    "sm:min-h-96",
                    "xl:min-h-128",
                  ])}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormActions
          dirty={dirty}
          pending={isSubmitting}
          disabled={!ready || uploading || !!pendingImage}
          onDiscard={discard}
          conflict={conflict}
          confirmDiscard={!!dirtyFields.description || !!dirtyFields.sketch}
        />
      </form>
    </Form>
  );
}
