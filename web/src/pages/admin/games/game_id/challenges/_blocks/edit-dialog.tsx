import { zodResolver } from "@hookform/resolvers/zod";
import {
  ClockFadingIcon,
  HashIcon,
  LibraryIcon,
  MinusIcon,
  PlusIcon,
  SaveIcon,
  StarIcon,
} from "lucide-react";
import { useContext, useMemo } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { z } from "zod";
import { updateGameChallenge } from "@/api/management/games/game_id/challenges/challenge_id";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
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
import { OptionalMark } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import type { GameChallengeView } from "@/models/game_challenge";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { curve } from "@/utils/math";
import { notifyApiError, parseRouteNumericId } from "@/utils/query";
import { parseTimestamp } from "@/utils/time";
import { Context } from "../../context";

interface EditDialogProps {
  onClose: () => void;
  gameChallenge: GameChallengeView;
}

function EditDialog(props: EditDialogProps) {
  const { onClose, gameChallenge } = props;
  const { t } = useTranslation();

  const { game_id } = useParams<{ game_id: string }>();
  const routeGameId = parseRouteNumericId(game_id);
  const { game } = useContext(Context);
  const sharedStore = useSharedStore();

  const formSchema = z.object({
    difficulty: z.number({
      message: t("game:challenge.form.difficulty.message"),
    }),
    max_pts: z.number({
      message: t("game:challenge.form.max_pts.message"),
    }),
    min_pts: z.number({
      message: t("game:challenge.form.min_pts.message"),
    }),
    bonus_ratios: z.array(
      z.object({
        value: z.number(),
      })
    ),
    frozen_at: z.date().optional(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      difficulty: gameChallenge.difficulty,
      max_pts: gameChallenge.max_pts,
      min_pts: gameChallenge.min_pts,
      bonus_ratios: (gameChallenge.bonus_ratios ?? []).map((value) => ({
        value,
      })),
      frozen_at: gameChallenge.frozen_at
        ? parseTimestamp(gameChallenge.frozen_at)
        : undefined,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "bonus_ratios",
  });

  const maxPts = form.watch("max_pts");
  const minPts = form.watch("min_pts");
  const difficulty = form.watch("difficulty");

  const data = useMemo(() => {
    const rangeFactor = Math.max(1, difficulty);
    const maxTime = 15 * rangeFactor;
    const step = Math.max(5, Math.ceil(maxTime / 20));
    const points: { times: number; pts: number }[] = [];

    for (let x = 0; x <= maxTime; x += step) {
      points.push({
        times: x,
        pts: curve(Number(maxPts), Number(minPts), Number(difficulty), x),
      });
    }

    return points;
  }, [maxPts, minPts, difficulty]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    const gid = routeGameId ?? game?.id ?? gameChallenge.game_id;
    const cid = gameChallenge.challenge_id;
    if (gid == null || cid == null) return;

    try {
      await updateGameChallenge({
        game_id: gid,
        challenge_id: cid,
        ...values,
        bonus_ratios: values.bonus_ratios.map(({ value }) => value),
        frozen_at: values.frozen_at ? values.frozen_at.toISOString() : null,
      });
      toast.success(
        t("game:challenge.actions.edit_config_success", {
          title: gameChallenge?.challenge_title,
        })
      );
      sharedStore?.setRefresh();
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
        "max-w-2xl",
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
        title={t("game:challenge.actions.edit._")}
        description={gameChallenge.challenge_title}
      />
      <DialogBody className="p-5 pt-4">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            autoComplete={"off"}
            className="flex min-h-0 flex-1 flex-col gap-5"
          >
            <DialogFormFields>
              <div
                className={cn([
                  "grid",
                  "grid-cols-1",
                  "sm:grid-cols-3",
                  "gap-3",
                ])}
              >
                <FormField
                  control={form.control}
                  name={"max_pts"}
                  render={({ field }) => (
                    <FormItem className={cn(["w-full"])}>
                      <FormLabel>
                        {t("game:challenge.form.max_pts._")}
                      </FormLabel>
                      <Field size={"sm"}>
                        <FieldIcon>
                          <HashIcon />
                        </FieldIcon>
                        <FormControl>
                          <NumberField
                            placeholder={t(
                              "game:challenge.form.max_pts.placeholder"
                            )}
                            ref={field.ref}
                            value={field.value}
                            onValueChange={field.onChange}
                          />
                        </FormControl>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name={"min_pts"}
                  render={({ field }) => (
                    <FormItem className={cn(["w-full"])}>
                      <FormLabel>
                        {t("game:challenge.form.min_pts._")}
                      </FormLabel>
                      <Field size={"sm"}>
                        <FieldIcon>
                          <HashIcon />
                        </FieldIcon>
                        <FormControl>
                          <NumberField
                            placeholder={t(
                              "game:challenge.form.min_pts.placeholder"
                            )}
                            ref={field.ref}
                            value={field.value}
                            onValueChange={field.onChange}
                          />
                        </FormControl>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name={"difficulty"}
                  render={({ field }) => (
                    <FormItem className={cn(["w-full"])}>
                      <FormLabel>
                        {t("game:challenge.form.difficulty._")}
                      </FormLabel>
                      <Field size={"sm"}>
                        <FieldIcon>
                          <HashIcon />
                        </FieldIcon>
                        <FormControl>
                          <NumberField
                            placeholder={t(
                              "game:challenge.form.difficulty.placeholder"
                            )}
                            ref={field.ref}
                            value={field.value}
                            onValueChange={field.onChange}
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
                name={"frozen_at"}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel optional>
                      {t("game:challenge.form.frozen_at")}
                    </FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <ClockFadingIcon />
                      </FieldIcon>
                      <FormControl>
                        <DateTimePicker
                          {...field}
                          clearable
                          placeholder={t(
                            "game:challenge.form.frozen_at_placeholder"
                          )}
                        />
                      </FormControl>
                    </Field>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <fieldset className="min-w-0">
                <legend className="mb-2 font-medium text-sm">
                  {t("game:challenge.form.bonus_ratio")}
                  <OptionalMark />
                </legend>
                <div
                  className={cn([
                    "grid",
                    "grid-cols-1",
                    "sm:grid-cols-2",
                    "lg:grid-cols-3",
                    "gap-3",
                  ])}
                >
                  {fields.map((ratio, ratioIndex) => (
                    <FormField
                      key={ratio.id}
                      control={form.control}
                      name={`bonus_ratios.${ratioIndex}.value`}
                      render={({ field }) => (
                        <FormItem
                          className={cn(["flex-1", "flex", "flex-col"])}
                        >
                          <div
                            className={cn(["flex", "items-center", "gap-3"])}
                          >
                            <Field size={"sm"} className={cn(["flex-1"])}>
                              <FieldIcon>
                                <StarIcon />
                              </FieldIcon>
                              <FormControl>
                                <NumberField
                                  ref={field.ref}
                                  aria-label={t(
                                    "game:challenge.form.bonus_ratio_item",
                                    { index: ratioIndex + 1 }
                                  )}
                                  placeholder={t(
                                    "game:challenge.form.bonus_ratio_item",
                                    { index: ratioIndex + 1 }
                                  )}
                                  value={field.value}
                                  onValueChange={field.onChange}
                                />
                              </FormControl>
                            </Field>
                            <Button
                              type={"button"}
                              icon={<MinusIcon />}
                              aria-label={`${t("common:actions.delete")} ${t("game:challenge.form.bonus_ratio_item", { index: ratioIndex + 1 })}`}
                              size={"sm"}
                              square
                              onClick={() => remove(ratioIndex)}
                            />
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ))}
                  <Button
                    type={"button"}
                    size={"sm"}
                    icon={<PlusIcon />}
                    aria-label={`${t("common:actions.add")} ${t("game:challenge.form.bonus_ratio")}`}
                    className={cn(["self-center"])}
                    square
                    onClick={() => append({ value: 0 })}
                  />
                </div>
              </fieldset>
              <ChartContainer
                config={{} satisfies ChartConfig}
                className={cn(["h-50", "w-full"])}
              >
                <AreaChart
                  accessibilityLayer
                  data={data}
                  margin={{
                    left: 12,
                    right: 12,
                  }}
                >
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey={"times"}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                  />
                  <YAxis dataKey={"pts"} />
                  <Area
                    dataKey="pts"
                    type="monotone"
                    fill="var(--color-foreground)"
                    fillOpacity={0.4}
                    stroke="var(--color-foreground)"
                  />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent indicator="line" hideLabel />}
                  />
                </AreaChart>
              </ChartContainer>
            </DialogFormFields>
            <DialogFormFooter
              confirmDiscard
              dirty={form.formState.isDirty}
              pending={form.formState.isSubmitting}
            >
              <Button
                type="submit"
                variant="solid"
                icon={<SaveIcon />}
                disabled={!form.formState.isDirty}
                loading={form.formState.isSubmitting}
              >
                {t("common:actions.save")}
              </Button>
            </DialogFormFooter>
          </form>
        </Form>
      </DialogBody>
    </Card>
  );
}

export { EditDialog };
