import { zodResolver } from "@hookform/resolvers/zod";
import {
  KeyIcon,
  LogInIcon,
  TypeIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { createTeam } from "@/api/games/game_id/teams";
import { joinTeam } from "@/api/games/game_id/teams/team_id";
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
import { Separator } from "@/components/ui/separator";
import { TextField } from "@/components/ui/text-field";
import { useGameStore } from "@/storages/game";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";

type Tab = "create" | "join";

interface TeamGatheringDialogProps {
  onClose: () => void;
}

function TeamGatheringDialog(props: TeamGatheringDialogProps) {
  const { onClose } = props;

  const { t } = useTranslation();

  const sharedStore = useSharedStore();
  const { currentGame } = useGameStore();
  const [tab, setTab] = useState<Tab>("create");

  const createFormSchema = z.object({
    name: z
      .string({
        message: t("team:form.name.required"),
      })
      .trim()
      .min(1, {
        message: t("team:form.name.required"),
      }),
  });

  const createForm = useForm<z.infer<typeof createFormSchema>>({
    resolver: zodResolver(createFormSchema),
    defaultValues: { name: "" },
  });

  async function onCreateFormSubmit(values: z.infer<typeof createFormSchema>) {
    if (!currentGame) return;

    try {
      const res = await createTeam({
        game_id: currentGame.id!,
        ...values,
      });
      toast.success(
        t("team:actions.create.success", { name: res?.team?.name })
      );
      sharedStore.setRefresh();
      onClose();
    } catch (error) {
      await notifyApiError(error);
    }
  }

  const joinFormSchema = z.object({
    token: z
      .string({
        message: t("team:form.invite_code.required"),
      })
      .regex(/^\d+:.*$/, {
        message: t("team:form.invite_code.invalid"),
      }),
  });

  const joinForm = useForm<z.infer<typeof joinFormSchema>>({
    resolver: zodResolver(joinFormSchema),
    defaultValues: { token: "" },
  });

  async function onJoinFormSubmit(values: z.infer<typeof joinFormSchema>) {
    const tokens = values.token.split(":");
    const team_id = Number(tokens[0]);
    const token = tokens[1];

    if (!currentGame) return;

    try {
      await joinTeam({
        game_id: currentGame.id!,
        team_id,
        token,
      });
      toast.success(t("team:actions.join.success"));
      sharedStore.setRefresh();
      onClose();
    } catch (error) {
      await notifyApiError(error, { title: t("team:actions.join.error") });
    }
  }

  const { isDirty: createDirty, isSubmitting: creating } = createForm.formState;
  const { isDirty: joinDirty, isSubmitting: joining } = joinForm.formState;
  const loading = creating || joining;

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
        icon={<UsersIcon />}
        title={t("team:actions.gather._")}
      />
      <DialogBody className="p-5 pt-4">
        <div className="flex gap-2">
          <Button
            variant={tab === "create" ? "tonal" : "ghost"}
            aria-pressed={tab === "create"}
            disabled={loading}
            size="sm"
            className="flex-1"
            onClick={() => {
              setTab("create");
              createForm.clearErrors();
            }}
          >
            <UserPlusIcon className={cn(["size-4"])} />
            {t("team:actions.gather.create.title")}
          </Button>
          <Separator orientation="vertical" />
          <Button
            variant={tab === "join" ? "tonal" : "ghost"}
            aria-pressed={tab === "join"}
            disabled={loading}
            size="sm"
            className="flex-1"
            onClick={() => {
              setTab("join");
              joinForm.clearErrors();
            }}
          >
            <LogInIcon className={cn(["size-4"])} />
            {t("team:actions.gather.join.title")}
          </Button>
        </div>

        {tab === "create" ? (
          <Form key="create" {...createForm}>
            <form
              onSubmit={createForm.handleSubmit(onCreateFormSubmit)}
              autoComplete="off"
              className="flex min-h-0 flex-1 flex-col gap-5"
            >
              <DialogFormFields>
                <FormField
                  control={createForm.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem className="min-w-0 flex-1">
                      <FormLabel className="sr-only">
                        {t("team:form.name._")}
                      </FormLabel>
                      <Field size="sm">
                        <FieldIcon>
                          <TypeIcon />
                        </FieldIcon>
                        <FormControl>
                          <TextField
                            {...field}
                            placeholder={t("team:form.name._")}
                          />
                        </FormControl>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </DialogFormFields>
              <DialogFormFooter dirty={createDirty} pending={loading}>
                <Button variant="solid" type="submit" loading={loading}>
                  {t("team:actions.gather.create._")}
                </Button>
              </DialogFormFooter>
            </form>
          </Form>
        ) : (
          <Form key="join" {...joinForm}>
            <form
              onSubmit={joinForm.handleSubmit(onJoinFormSubmit)}
              autoComplete="off"
              className="flex min-h-0 flex-1 flex-col gap-5"
            >
              <DialogFormFields>
                <FormField
                  control={joinForm.control}
                  name="token"
                  render={({ field }) => (
                    <FormItem className="min-w-0 flex-1">
                      <FormLabel className="sr-only">
                        {t("team:form.invite_code._")}
                      </FormLabel>
                      <Field size="sm">
                        <FieldIcon>
                          <KeyIcon />
                        </FieldIcon>
                        <FormControl>
                          <TextField
                            {...field}
                            placeholder={t("team:form.invite_code._")}
                          />
                        </FormControl>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </DialogFormFields>
              <DialogFormFooter
                confirmDiscard
                dirty={joinDirty}
                pending={loading}
              >
                <Button variant="solid" type="submit" loading={loading}>
                  {t("team:actions.gather.join._")}
                </Button>
              </DialogFormFooter>
            </form>
          </Form>
        )}
      </DialogBody>
    </Card>
  );
}

export { TeamGatheringDialog };
