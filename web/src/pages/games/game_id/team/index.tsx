import { zodResolver } from "@hookform/resolvers/zod";
import { InfoIcon, MailIcon, MessageCircleIcon, TypeIcon } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { updateTeam } from "@/api/games/game_id/teams/us";
import { deleteTeamAvatar } from "@/api/games/game_id/teams/us/avatar";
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
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { TextField } from "@/components/ui/text-field";
import { AvatarField } from "@/components/widgets/avatar-field";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { PlayerTeamView } from "@/models/team";
import { useGameStore } from "@/storages/game";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError, parseRouteNumericId } from "@/utils/query";
import { getGamePhase } from "@/utils/time";

function teamValues(team: PlayerTeamView) {
  return {
    name: team.name,
    email: team.email ?? "",
    slogan: team.slogan ?? "",
  };
}

export default function Index() {
  const { currentGame, selfTeam: storedTeam, setSelfTeam } = useGameStore();
  const gameId = parseRouteNumericId(useParams().game_id);
  const selfTeam = storedTeam?.game_id === gameId ? storedTeam : undefined;
  const { setRefresh } = useSharedStore();
  const { t } = useTranslation();

  const [avatarPending, setAvatarPending] = useState(false);
  const phase = getGamePhase(currentGame ?? {});

  const formSchema = z.object({
    name: z.string().trim().min(1, t("team:form.name.required")),
    email: z.string(),
    slogan: z.string(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", email: "", slogan: "" },
  });

  const { dirty, ready, commit, discard, conflict } = useFormDraft(
    form,
    selfTeam && teamValues(selfTeam),
    selfTeam?.id
  );
  const { isSubmitting: pending, dirtyFields } = form.formState;
  const disabled =
    !ready || currentGame?.id !== gameId || phase == null || phase === "ended";

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (
      !selfTeam ||
      !currentGame ||
      !dirty ||
      disabled ||
      pending ||
      avatarPending
    )
      return;
    try {
      const res = await updateTeam({
        id: selfTeam.id,
        game_id: selfTeam.game_id,
        name: dirtyFields.name ? values.name : undefined,
        email: dirtyFields.email ? values.email : undefined,
        slogan: dirtyFields.slogan ? values.slogan : undefined,
      });

      commit(teamValues(res.team));
      if (useGameStore.getState().selfTeam?.id === selfTeam.id)
        setSelfTeam(res.team);
      setRefresh();
      toast.success(
        t("team:actions.update.success", { name: res?.team?.name })
      );
    } catch (error) {
      await notifyApiError(error);
    }
  }

  async function handleAvatarUpload(file: File) {
    if (!selfTeam || pending || avatarPending) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error(t("team:avatar.upload.size_error.title"), {
        description: t("team:avatar.upload.size_error.description"),
      });
      return;
    }

    setAvatarPending(true);
    toast.loading(t("team:avatar.upload.progress", { percent: "0" }), {
      id: "team-avatar-upload",
    });

    try {
      await uploadFile(
        `/api/games/${selfTeam.game_id}/teams/us/avatar`,
        [file],
        ({ percent }) => {
          toast.loading(
            t("team:avatar.upload.progress", { percent: percent.toFixed(0) }),
            {
              id: "team-avatar-upload",
            }
          );
        }
      );
      toast.success(t("team:avatar.upload.success"), {
        id: "team-avatar-upload",
      });
      setRefresh();
    } catch (error) {
      await notifyApiError(error, {
        id: "team-avatar-upload",
        title: t("team:avatar.upload.error"),
      });
    } finally {
      setAvatarPending(false);
    }
  }

  async function handleAvatarDelete() {
    if (!selfTeam || pending || avatarPending) return;
    setAvatarPending(true);
    try {
      await deleteTeamAvatar({
        game_id: selfTeam.game_id,
        team_id: selfTeam.id,
      });

      const current = useGameStore.getState().selfTeam;
      if (current?.id === selfTeam.id)
        setSelfTeam({ ...current, avatar_hash: null });
      toast.success(
        t("team:avatar.team_delete_success", { name: selfTeam?.name })
      );
    } finally {
      setAvatarPending(false);
      setRefresh();
    }
  }

  return (
    <>
      <title>{`${t("team:_")} - ${currentGame?.title}`}</title>
      <div
        className={cn([
          "flex",
          "flex-col",
          "flex-1",
          "p-4",
          "sm:p-6",
          "lg:p-10",
          "xl:mx-50",
          "lg:mx-30",
          "gap-5",
        ])}
      >
        <PageTitle as="h2" icon={<InfoIcon />}>
          {t("team:info")}
        </PageTitle>
        <Separator />
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            autoComplete={"off"}
            className={cn(["flex", "flex-col", "flex-1", "gap-8"])}
          >
            <div
              inert={!ready || pending}
              className={cn([
                "flex",
                "flex-col",
                "gap-5",
                "items-stretch",
                "sm:flex-row",
                "sm:items-center",
              ])}
            >
              <div
                className={cn([
                  "flex",
                  "flex-col",
                  "gap-8",
                  "flex-1",
                  "min-w-0",
                ])}
              >
                <FormField
                  control={form.control}
                  name={"name"}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("team:name")}</FormLabel>
                      <Field>
                        <FieldIcon>
                          <TypeIcon />
                        </FieldIcon>
                        <FormControl>
                          <TextField
                            disabled={disabled}
                            placeholder={t("team:name")}
                            {...field}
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
                  name={"email"}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel optional>{t("team:email")}</FormLabel>
                      <Field>
                        <FieldIcon>
                          <MailIcon />
                        </FieldIcon>
                        <FormControl>
                          <TextField
                            disabled={disabled}
                            placeholder={t("team:email")}
                            {...field}
                            value={field.value || ""}
                            onChange={field.onChange}
                          />
                        </FormControl>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <AvatarField
                label={t("team:avatar._")}
                src={
                  selfTeam?.avatar_hash &&
                  `/api/media?hash=${selfTeam.avatar_hash}`
                }
                fallback={selfTeam?.name?.charAt(0)}
                pending={avatarPending}
                onUpload={handleAvatarUpload}
                onDelete={handleAvatarDelete}
              />
            </div>
            <FormField
              control={form.control}
              name={"slogan"}
              render={({ field }) => (
                <FormItem inert={!ready || pending}>
                  <FormLabel optional>{t("team:slogan._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <MessageCircleIcon />
                    </FieldIcon>
                    <FormControl>
                      <TextField
                        disabled={disabled}
                        placeholder={t("team:slogan._")}
                        {...field}
                        value={field.value || ""}
                        onChange={field.onChange}
                      />
                    </FormControl>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className={cn(["flex-1"])} />
            <FormActions
              dirty={dirty}
              conflict={conflict}
              pending={pending}
              onDiscard={discard}
              disabled={disabled || avatarPending}
            />
          </form>
        </Form>
      </div>
    </>
  );
}
