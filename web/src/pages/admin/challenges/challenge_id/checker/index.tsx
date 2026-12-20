import { zodResolver } from "@hookform/resolvers/zod";
import {
  CircleCheckIcon,
  CircleXIcon,
  LayoutTemplateIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";
import {
  type DiagnosticMarker,
  lintChallengeChecker,
  updateChallengeChecker,
} from "@/api/management/challenges/challenge_id/checker";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDebounce } from "@/hooks/use-debounce";
import { useFormDraft } from "@/hooks/use-form-draft";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { useChallengeEditor } from "../context";

import leetChecker from "./_blocks/examples/leet.lua?raw";
import leetCustomKeyChecker from "./_blocks/examples/leet-custom-key.lua?raw";
import regexChecker from "./_blocks/examples/regex.lua?raw";
import simpleChecker from "./_blocks/examples/simple.lua?raw";
import suidChecker from "./_blocks/examples/suid.lua?raw";
import suidCustomKeyChecker from "./_blocks/examples/suid-custom-key.lua?raw";

const checkerMap = {
  simple: simpleChecker,
  regex: regexChecker,
  suid: suidChecker,
  suid_custom_key: suidCustomKeyChecker,
  leet: leetChecker,
  leet_custom_key: leetCustomKeyChecker,
};

type CheckerTemplate = keyof typeof checkerMap;

export default function Index() {
  const { t } = useTranslation();

  const { challenge, saved } = useChallengeEditor();
  const editorLabelId = useId();
  const [lint, setLint] = useState<Array<DiagnosticMarker>>();
  const [lintState, setLintState] = useState<
    "idle" | "checking" | "valid" | "invalid" | "error"
  >("idle");

  const formSchema = z.object({
    checker: z.string({
      message: t("challenge:checker.form.script_required"),
    }),
  });

  const snapshot = { checker: challenge.checker ?? "" };
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: snapshot,
  });
  const { dirty, ready, discard, commit, conflict, resetKey } = useFormDraft(
    form,
    snapshot,
    challenge.id
  );

  const pending = form.formState.isSubmitting;

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!ready || !dirty || pending) return;
    try {
      await updateChallengeChecker({ id: challenge.id, ...values });
      commit(values);
      saved(values);
      toast.success(
        t("challenge:checker.actions.update_success", {
          title: challenge.title,
        })
      );
    } catch (error) {
      await notifyApiError(error);
    }
  }

  const checker = form.watch("checker");
  const debouncedChecker = useDebounce(checker, 500);

  useEffect(() => {
    let active = true;
    if (!debouncedChecker) {
      setLint([]);
      setLintState("idle");
      return () => {
        active = false;
      };
    }

    setLintState("checking");
    const challengeId = challenge.id;
    async function lintChecker() {
      try {
        const res = await lintChallengeChecker({
          id: challengeId,
          checker: debouncedChecker,
        });
        if (active) {
          setLint(res.markers);
          setLintState(res.markers.length === 0 ? "valid" : "invalid");
        }
      } catch {
        if (active) {
          setLint([]);
          setLintState("error");
        }
      }
    }

    void lintChecker();

    return () => {
      active = false;
    };
  }, [challenge.id, debouncedChecker]);

  const isLintPending = checker !== debouncedChecker;
  const displayedLintState = isLintPending ? "checking" : lintState;
  const lintStatusMessage = {
    idle: t("challenge:checker.lint.idle"),
    checking: t("challenge:checker.lint.checking"),
    valid: t("challenge:checker.lint.valid"),
    invalid: t("challenge:checker.lint.invalid", {
      count: lint?.length ?? 0,
    }),
    error: t("challenge:checker.lint.error"),
  }[displayedLintState];

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        autoComplete={"off"}
        className={cn(["flex", "flex-col", "flex-1", "gap-2"])}
      >
        <div
          className="flex min-w-0 flex-1 flex-col gap-2"
          inert={!ready || pending}
        >
          <Field size="sm">
            <FieldIcon>
              <LayoutTemplateIcon />
            </FieldIcon>
            <Select
              value={
                Object.entries(checkerMap).find(
                  ([, script]) => script === checker
                )?.[0] ?? null
              }
              onValueChange={(value) => {
                const key = value as CheckerTemplate;
                form.setValue("checker", checkerMap[key], {
                  shouldDirty: true,
                });
              }}
            >
              <SelectTrigger aria-label={t("challenge:checker.templates._")}>
                <SelectValue placeholder={t("challenge:checker.templates._")} />
              </SelectTrigger>
              <SelectContent>
                {[
                  {
                    value: "simple",
                    content: t("challenge:checker.templates.simple"),
                  },
                  {
                    value: "regex",
                    content: t("challenge:checker.templates.regex"),
                  },
                  {
                    value: "suid",
                    content: t("challenge:checker.templates.suid"),
                  },
                  {
                    value: "suid_custom_key",
                    content: t("challenge:checker.templates.suid_custom_key"),
                  },
                  {
                    value: "leet",
                    content: t("challenge:checker.templates.leet"),
                  },
                  {
                    value: "leet_custom_key",
                    content: t("challenge:checker.templates.leet_custom_key"),
                  },
                ].map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.content}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Alert
            data-testid="checker-lint-status"
            className={cn([
              "h-7",
              "min-h-7",
              "shrink-0",
              "rounded-md",
              "px-2.5",
              "py-0",
              "grid-cols-[auto_1fr]",
              "items-center",
              "gap-x-1.5",
              "gap-y-0",
              "has-[>svg]:grid-cols-[14px_1fr]",
              "[&>svg]:size-3.5",
              "[&>svg]:translate-y-0",
              displayedLintState === "idle" && [
                "border-border",
                "bg-muted/30",
                "text-muted-foreground",
              ],
              displayedLintState === "checking" && [
                "border-primary/30",
                "bg-primary/10",
                "text-primary",
              ],
              displayedLintState === "valid" && [
                "border-success/40",
                "bg-success/10",
                "text-success",
              ],
              displayedLintState === "invalid" && [
                "border-warning/40",
                "bg-warning/10",
                "text-warning",
              ],
              displayedLintState === "error" && [
                "border-error/40",
                "bg-error/10",
                "text-error",
              ],
            ])}
          >
            {displayedLintState === "checking" ? (
              <LoaderCircleIcon className={cn(["animate-spin"])} />
            ) : displayedLintState === "valid" ? (
              <CircleCheckIcon />
            ) : displayedLintState === "invalid" ? (
              <TriangleAlertIcon />
            ) : displayedLintState === "error" ? (
              <CircleXIcon />
            ) : null}
            <AlertDescription
              className={cn([
                "self-center",
                "min-h-0",
                "text-inherit",
                "text-xs",
                "font-normal",
                "leading-none",
              ])}
            >
              {lintStatusMessage}
            </AlertDescription>
          </Alert>
          <FormField
            control={form.control}
            name={"checker"}
            render={({ field }) => (
              <FormItem className={cn(["flex-1", "flex", "flex-col"])}>
                <FormLabel id={editorLabelId} optional>
                  {t("challenge:edit.checker")}
                </FormLabel>
                <FormControl>
                  <Editor
                    key={resetKey}
                    {...field}
                    aria-labelledby={editorLabelId}
                    value={field.value ?? ""}
                    lang={"lua"}
                    tabSize={4}
                    showLineNumbers
                    className={cn(["h-full", "min-h-120"])}
                    diagnostics={isLintPending ? [] : lint}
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
          disabled={!ready}
          onDiscard={discard}
          confirmDiscard
        />
      </form>
    </Form>
  );
}
