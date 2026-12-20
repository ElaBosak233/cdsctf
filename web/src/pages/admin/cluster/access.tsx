import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2Icon,
  EthernetPortIcon,
  GlobeIcon,
  InfoIcon,
  RefreshCwIcon,
  RouteIcon,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import {
  clusterAccessQueryKey,
  updateClusterAccess,
  useClusterAccess,
} from "@/api/management/cluster";
import { Button } from "@/components/ui/button";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { FormActions } from "@/components/ui/form-actions";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { ClusterAccess } from "@/models/cluster";
import { useConfigStore } from "@/storages/config";
import { notifyApiError } from "@/utils/query";

function previewHost(value: string) {
  const host = value.trim();
  if (host.includes(":")) {
    const ip = host.replace(/^\[(.*)\]$/, "$1");
    if (!z.ipv6().safeParse(ip).success || /^[0:]+$/.test(ip)) return null;
    return `[${ip}]`;
  }
  if (/^[\d.]+$/.test(host)) {
    return host !== "0.0.0.0" && z.ipv4().safeParse(host).success ? host : null;
  }
  return z.hostname().safeParse(host).success ? host.toLowerCase() : null;
}

function AccessForm({ config }: { config: ClusterAccess }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const form = useForm<ClusterAccess>({ defaultValues: config });
  const { dirty, discard, commit, conflict } = useFormDraft(form, config);
  const { isSubmitting, dirtyFields } = form.formState;
  const [traffic, entry] = form.watch(["traffic", "public_entry"]);
  const expose = traffic === "expose";
  const host = previewHost(entry ?? "");
  const entryChanged = expose && dirtyFields.public_entry;

  async function save(values: ClusterAccess) {
    if (!dirty || isSubmitting || (expose && !host)) return;
    try {
      const response = await updateClusterAccess({
        traffic: values.traffic,
        public_entry: entryChanged ? values.public_entry?.trim() : undefined,
      });
      client.setQueryData(clusterAccessQueryKey, response);
      commit(response);
      if (config.public_entry !== response.public_entry) {
        void client.invalidateQueries({
          queryKey: ["admin", "cluster", "network"],
        });
      }
      void client.invalidateQueries({ queryKey: ["admin", "instances"] });
      void client.invalidateQueries({ queryKey: ["challenge-instances"] });
      toast.success(t("cluster:access.saved"));
    } catch (error) {
      await notifyApiError(error);
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(save)}
        autoComplete="off"
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
          <PageTitle icon={<RouteIcon />}>
            {t("cluster:access.title")}
          </PageTitle>
          <span className="flex items-center gap-2 text-muted-foreground text-sm">
            <CheckCircle2Icon className="size-4" />
            {t("cluster:access.current", {
              mode: t(`cluster:traffic.${config.traffic}`),
            })}
          </span>
        </header>
        <FormField
          control={form.control}
          name="traffic"
          render={({ field }) => (
            <FormItem className="gap-2">
              <FormLabel>{t("cluster:access.method")}</FormLabel>
              <Field>
                <FieldIcon>
                  <RouteIcon />
                </FieldIcon>
                <Select
                  disabled={isSubmitting}
                  value={field.value}
                  onValueChange={(mode) => {
                    if (mode !== "proxy" && mode !== "expose") return;
                    field.onChange(mode);
                    if (mode === "proxy") form.resetField("public_entry");
                  }}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="proxy">
                      {t("cluster:traffic.proxy")}
                    </SelectItem>
                    <SelectItem value="expose">
                      {t("cluster:traffic.expose")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <FormDescription>
                {expose ? (
                  t("cluster:access.expose")
                ) : (
                  <Trans
                    i18nKey="cluster:access.proxy"
                    components={{
                      project: (
                        <a
                          href="https://github.com/XDSEC/WebSocketReflectorX"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium underline decoration-muted-foreground/50 underline-offset-4 hover:text-foreground"
                        >
                          WebSocketReflectorX
                        </a>
                      ),
                    }}
                  />
                )}
              </FormDescription>
            </FormItem>
          )}
        />
        {expose && (
          <FormField
            control={form.control}
            name="public_entry"
            render={({ field }) => (
              <FormItem className="gap-2">
                <FormLabel>{t("cluster:access.address")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <GlobeIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      disabled={isSubmitting}
                      spellCheck={false}
                      className="font-mono"
                      placeholder="node.example.org"
                      value={field.value ?? ""}
                      required
                      aria-invalid={!!entry && !host}
                      maxLength={255}
                    />
                  </FormControl>
                </Field>
                <FormDescription>
                  {t("cluster:access.address_help")}
                </FormDescription>
                {host ? (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
                    <EthernetPortIcon className="size-4" />
                    {t("cluster:access.preview")}
                    <code className="wrap-anywhere text-foreground">
                      {host}:31842
                    </code>
                  </p>
                ) : entry ? (
                  <FormMessage role="alert" className="text-error">
                    {t("cluster:access.invalid")}
                  </FormMessage>
                ) : null}
              </FormItem>
            )}
          />
        )}
        <FormActions
          className="mt-auto"
          dirty={dirty}
          pending={isSubmitting}
          onDiscard={discard}
          conflict={conflict}
          disabled={expose && !host}
        >
          <p
            role="status"
            className="flex items-center gap-2 text-muted-foreground text-sm"
          >
            <InfoIcon className="size-4 shrink-0" />
            {t(
              entryChanged
                ? "cluster:access.change_address"
                : "cluster:access.change_method"
            )}
          </p>
        </FormActions>
      </form>
    </Form>
  );
}

export default function Access() {
  const { t } = useTranslation();
  const title = useConfigStore((state) => state.config?.meta?.title);
  const query = useClusterAccess();
  return (
    <div className="relative flex min-w-0 flex-1 flex-col px-5 py-6 sm:px-8 lg:px-12 lg:py-9">
      <title>{`${t("cluster:access.title")} - ${title}`}</title>
      <LoadingOverlay loading={query.isPending} />
      {query.data ? (
        <AccessForm config={query.data} />
      ) : (
        query.isError && (
          <div className="m-auto space-y-4 text-center">
            <p>{t("common:errors.default.title")}</p>
            <Button
              variant="outline"
              icon={<RefreshCwIcon />}
              onClick={() => void query.refetch()}
            >
              {t("common:actions.refresh")}
            </Button>
          </div>
        )
      )}
    </div>
  );
}
