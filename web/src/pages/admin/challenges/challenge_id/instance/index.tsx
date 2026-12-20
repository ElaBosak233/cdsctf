import { zodResolver } from "@hookform/resolvers/zod";
import {
  ClockIcon,
  ContainerIcon,
  CpuIcon,
  DownloadIcon,
  HandshakeIcon,
  KeyIcon,
  MemoryStickIcon,
  MinusIcon,
  NetworkIcon,
  PlusIcon,
  TextIcon,
  TrashIcon,
} from "lucide-react";

import { useFieldArray, useForm, useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import { updateChallengeInstance } from "@/api/management/challenges/challenge_id/instance";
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
import { FormActions } from "@/components/ui/form-actions";
import { OptionalMark } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { Instance as ChallengeInstance } from "@/models/challenge";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { useChallengeEditor } from "../context";

type InstanceFormValues = Required<ChallengeInstance>;

export default function Index() {
  const { t } = useTranslation();

  const { challenge, saved } = useChallengeEditor();

  const formSchema = z.object({
    duration: z.number({
      message: t("challenge:form.instance.duration.message"),
    }),
    internet: z.boolean({
      message: t("challenge:form.instance.internet.message"),
    }),
    containers: z.array(
      z.object({
        image: z
          .string()
          .trim()
          .min(1, t("challenge:form.instance.containers.image.message")),
        cpu_limit: z.number({
          message: t("challenge:form.instance.containers.cpu_limit.message"),
        }),
        memory_limit: z.number({
          message: t("challenge:form.instance.containers.memory_limit.message"),
        }),
        image_pull_policy: z.string({
          message: t(
            "challenge:form.instance.containers.image_pull_policy.message"
          ),
        }),
        envs: z.array(
          z.object({
            key: z.string().min(1, {
              message: t("challenge:form.instance.containers.envs.key.message"),
            }),
            value: z.string().min(1, {
              message: t(
                "challenge:form.instance.containers.envs.value.message"
              ),
            }),
          })
        ),
        ports: z.array(
          z.object({
            port: z
              .number({
                message: t(
                  "challenge:form.instance.containers.ports.port.message"
                ),
              })
              .min(0)
              .max(65535),
            protocol: z.enum(["TCP", "UDP"]),
          })
        ),
      })
    ),
  });

  const snapshot = {
    duration: challenge.instance?.duration ?? 1800,
    internet: challenge.instance?.internet ?? false,
    containers: (challenge.instance?.containers ?? []).map((container) => ({
      ...container,
      ports: container.ports ?? [],
      envs: container.envs ?? [],
    })),
  };
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: snapshot,
  });
  const { dirty, ready, discard, commit, conflict } = useFormDraft(
    form,
    snapshot,
    challenge.id
  );

  const containers = useFieldArray({
    control: form.control,
    name: "containers",
  });

  const pending = form.formState.isSubmitting;

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!ready || !dirty || pending) return;
    try {
      await updateChallengeInstance({ id: challenge.id, instance: values });
      commit(values);
      saved({ instance: values });
      toast.success(
        t("challenge:actions.instance_update.success", {
          title: challenge.title,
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
          <div
            className={cn(["grid", "grid-cols-1", "sm:grid-cols-2", "gap-5"])}
          >
            <FormField
              control={form.control}
              name={"duration"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>
                    {t("challenge:form.instance.duration._")}
                  </FormLabel>
                  <Field>
                    <FieldIcon>
                      <ClockIcon />
                    </FieldIcon>
                    <FormControl>
                      <NumberField
                        placeholder={t(
                          "challenge:form.instance.duration.placeholder"
                        )}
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
              name={"internet"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>
                    {t("challenge:form.instance.internet._")}
                  </FormLabel>
                  <Field>
                    <FieldIcon>
                      <NetworkIcon />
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
                          {t("challenge:form.instance.internet.true")}
                        </SelectItem>
                        <SelectItem value="false">
                          {t("challenge:form.instance.internet.false")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          {containers.fields.map((container, containerIndex) => (
            <div
              key={container.id}
              className="flex min-w-0 flex-col gap-5 rounded-lg border p-3 sm:p-5"
            >
              <FormField
                control={form.control}
                name={`containers.${containerIndex}.image`}
                render={({ field }) => (
                  <FormItem className={cn(["w-full"])}>
                    <FormLabel>
                      {t("challenge:form.instance.containers.image._")}
                    </FormLabel>
                    <Field>
                      <FieldIcon>
                        <ContainerIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          placeholder={t(
                            "challenge:form.instance.containers.image.placeholder"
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
              <div className={cn(["flex", "flex-col", "gap-5", "sm:flex-row"])}>
                <FormField
                  control={form.control}
                  name={`containers.${containerIndex}.cpu_limit`}
                  render={({ field }) => (
                    <FormItem className={cn(["w-full", "sm:w-1/3"])}>
                      <FormLabel>
                        {t("challenge:form.instance.containers.cpu_limit._")}
                      </FormLabel>
                      <Field>
                        <FieldIcon>
                          <CpuIcon />
                        </FieldIcon>
                        <FormControl>
                          <NumberField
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
                  name={`containers.${containerIndex}.memory_limit`}
                  render={({ field }) => (
                    <FormItem className={cn(["w-full", "sm:w-1/3"])}>
                      <FormLabel>
                        {t("challenge:form.instance.containers.memory_limit._")}
                      </FormLabel>
                      <Field>
                        <FieldIcon>
                          <MemoryStickIcon />
                        </FieldIcon>
                        <FormControl>
                          <NumberField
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
                  name={`containers.${containerIndex}.image_pull_policy`}
                  render={({ field }) => (
                    <FormItem className={cn(["w-full", "sm:w-1/3"])}>
                      <FormLabel>
                        {t(
                          "challenge:form.instance.containers.image_pull_policy._"
                        )}
                      </FormLabel>
                      <Field>
                        <FieldIcon>
                          <DownloadIcon />
                        </FieldIcon>
                        <Select
                          {...field}
                          onValueChange={field.onChange}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="Always">
                              {t(
                                "challenge:form.instance.containers.image_pull_policy.always"
                              )}
                            </SelectItem>
                            <SelectItem value="IfNotPresent">
                              {t(
                                "challenge:form.instance.containers.image_pull_policy.if_not_present"
                              )}
                            </SelectItem>
                            <SelectItem value="Never">
                              {t(
                                "challenge:form.instance.containers.image_pull_policy.never"
                              )}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <ContainerOptions containerIndex={containerIndex} />
              <Button
                type={"button"}
                variant={"tonal"}
                level={"error"}
                size={"sm"}
                icon={<TrashIcon />}
                onClick={() => containers.remove(containerIndex)}
              >
                {t("challenge:form.instance.containers.actions.delete")}
              </Button>
            </div>
          ))}
          <Button
            type={"button"}
            variant={"tonal"}
            size={"sm"}
            icon={<PlusIcon />}
            onClick={() =>
              containers.append({
                image: "",
                cpu_limit: 1,
                memory_limit: 1024,
                envs: [],
                ports: [],
                image_pull_policy: "Always",
              })
            }
          >
            {t("challenge:form.instance.containers.actions.add")}
          </Button>
        </div>
        <FormActions
          dirty={dirty}
          pending={pending}
          conflict={conflict}
          disabled={!ready}
          onDiscard={discard}
        />
      </form>
    </Form>
  );
}

function ContainerOptions({ containerIndex }: { containerIndex: number }) {
  const { t } = useTranslation();
  const form = useFormContext<InstanceFormValues>();
  const ports = useFieldArray({
    control: form.control,
    name: `containers.${containerIndex}.ports` as const,
  });
  const envs = useFieldArray({
    control: form.control,
    name: `containers.${containerIndex}.envs` as const,
  });

  return (
    <>
      <fieldset className="@container min-w-0">
        <legend className="mb-2 text-sm font-medium">
          {t("challenge:form.instance.containers.ports._")}
          <OptionalMark />
        </legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(24rem,100%),1fr))] gap-3">
          {ports.fields.map((port, portIndex) => (
            <div
              key={port.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 @sm:flex"
            >
              <FormField
                control={form.control}
                name={`containers.${containerIndex}.ports.${portIndex}.port`}
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-1">
                    <FormLabel className="sr-only">
                      {t("challenge:form.instance.containers.ports.port._")}
                    </FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <MemoryStickIcon />
                      </FieldIcon>
                      <FormControl>
                        <NumberField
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
                name={`containers.${containerIndex}.ports.${portIndex}.protocol`}
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-1">
                    <FormLabel className="sr-only">
                      {t("challenge:form.instance.containers.ports.protocol._")}
                    </FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <HandshakeIcon />
                      </FieldIcon>
                      <Select
                        {...field}
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="TCP">
                            {t(
                              "challenge:form.instance.containers.ports.protocol.tcp"
                            )}
                          </SelectItem>
                          <SelectItem value="UDP">
                            {t(
                              "challenge:form.instance.containers.ports.protocol.udp"
                            )}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button
                type={"button"}
                icon={<MinusIcon />}
                aria-label={t("common:actions.delete")}
                className="col-start-2 row-start-1"
                size={"sm"}
                square
                onClick={() => ports.remove(portIndex)}
              />
            </div>
          ))}
          <Button
            type={"button"}
            size={"sm"}
            icon={<PlusIcon />}
            aria-label={t("common:actions.add")}
            className="self-start"
            square
            onClick={() => ports.append({ port: Number.NaN, protocol: "TCP" })}
          />
        </div>
      </fieldset>
      <fieldset className="@container min-w-0">
        <legend className="mb-2 text-sm font-medium">
          {t("challenge:form.instance.containers.envs._")}
          <OptionalMark />
        </legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(24rem,100%),1fr))] gap-3">
          {envs.fields.map((env, envIndex) => (
            <div
              key={env.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 @sm:flex"
            >
              <FormField
                control={form.control}
                name={`containers.${containerIndex}.envs.${envIndex}.key`}
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-1">
                    <FormLabel className="sr-only">
                      {t("challenge:form.instance.containers.envs.key._")}
                    </FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <KeyIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          placeholder={t(
                            "challenge:form.instance.containers.envs.key._"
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
                name={`containers.${containerIndex}.envs.${envIndex}.value`}
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-1">
                    <FormLabel className="sr-only">
                      {t("challenge:form.instance.containers.envs.value._")}
                    </FormLabel>
                    <Field size={"sm"}>
                      <FieldIcon>
                        <TextIcon />
                      </FieldIcon>
                      <FormControl>
                        <TextField
                          {...field}
                          placeholder={t(
                            "challenge:form.instance.containers.envs.value._"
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
              <Button
                type={"button"}
                icon={<MinusIcon />}
                aria-label={t("common:actions.delete")}
                className="col-start-2 row-start-1"
                size={"sm"}
                square
                onClick={() => envs.remove(envIndex)}
              />
            </div>
          ))}
          <Button
            type={"button"}
            size={"sm"}
            icon={<PlusIcon />}
            aria-label={t("common:actions.add")}
            className="self-start"
            square
            onClick={() => envs.append({ key: "", value: "" })}
          />
        </div>
      </fieldset>
    </>
  );
}
