import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { getConfigs, updateConfig } from "@/api/management/configs";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { FormActions } from "@/components/ui/form-actions";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { AdminConfig, UpdateConfigRequest } from "@/models/config";
import { useConfigStore } from "@/storages/config";
import { notifyApiError } from "@/utils/query";

interface ConfigFormProps<T extends FieldValues> {
  form: UseFormReturn<T>;
  title: string;
  heading?: string;
  icon: ReactNode;
  success: string;
  toValues: (config: AdminConfig) => T;
  toRequest: (values: T) => UpdateConfigRequest;
  children: ReactNode;
}

export function ConfigForm<T extends FieldValues>({
  form,
  title,
  heading = title,
  icon,
  success,
  toValues,
  toRequest,
  children,
}: ConfigFormProps<T>) {
  const { t } = useTranslation();
  const siteTitle = useConfigStore((state) => state.config?.meta?.title);
  const queryClient = useQueryClient();
  const {
    data: config,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["admin", "config"],
    queryFn: getConfigs,
    select: (response) => response.config,
  });
  // A refresh of a different settings section must not invalidate this draft.
  const { dirty, ready, discard, commit, conflict } = useFormDraft(
    form,
    config && toValues(config)
  );
  const { isSubmitting: pending } = form.formState;

  async function save(values: T) {
    if (!ready || !dirty || pending) return;
    try {
      const response = await updateConfig(toRequest(values));
      commit(toValues(response.config));
      queryClient.setQueryData(["admin", "config"], response);
      void queryClient.invalidateQueries({ queryKey: ["configs"] });
      toast.success(success);
    } catch (error) {
      await notifyApiError(error);
    }
  }

  if (!config && isError) {
    return (
      <div className="m-auto space-y-4 text-center">
        <p>{t("common:errors.default.title")}</p>
        <Button
          variant="outline"
          icon={<RefreshCwIcon />}
          loading={isFetching}
          onClick={() => void refetch()}
        >
          {t("common:actions.refresh")}
        </Button>
      </div>
    );
  }

  return (
    <Form {...form}>
      <title>{`${title} - ${siteTitle}`}</title>
      <form
        onSubmit={form.handleSubmit(save)}
        autoComplete="off"
        className="relative flex min-h-(--app-content-height) flex-col gap-3 p-4 sm:p-6 lg:mx-30 lg:p-10 xl:mx-60"
      >
        <LoadingOverlay loading={!ready} />
        <PageTitle icon={icon}>{heading}</PageTitle>
        <Separator />
        <div inert={!ready || pending} className="flex min-w-0 flex-col gap-3">
          {children}
        </div>
        <FormActions
          className="mt-auto"
          dirty={dirty}
          conflict={conflict}
          pending={pending}
          disabled={!ready}
          onDiscard={discard}
        />
      </form>
    </Form>
  );
}
