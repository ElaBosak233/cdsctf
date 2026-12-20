import { BugIcon, FlagIcon, LockIcon, SendIcon } from "lucide-react";
import { useContext, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { debugCreateSubmission } from "@/api/management/submissions";
import { createSubmission } from "@/api/submissions";
import { Button } from "@/components/ui/button";
import { Field, FieldIcon } from "@/components/ui/field";
import { TextField } from "@/components/ui/text-field";
import { Typography } from "@/components/ui/typography";
import { Status } from "@/models/submission";
import { useCheckerStore } from "@/storages/checker";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";
import { Context } from "./context";

function SubmitSection() {
  const { t } = useTranslation();

  const { challenge, team, debug, cheated } = useContext(Context);
  const { add } = useCheckerStore();
  const [flag, setFlag] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const challengeId = challenge?.id;
  const content = flag.trim();
  const disabled =
    cheated ||
    pending ||
    !content ||
    !Number.isFinite(challengeId) ||
    (!debug && team && (team.id == null || team.game_id == null));

  async function submit() {
    if (submitting.current || disabled || challengeId == null) return;

    submitting.current = true;
    setPending(true);
    try {
      if (debug) {
        const result = await debugCreateSubmission({
          challenge_id: challengeId,
          content,
        });
        showDebugResult(result.status);
        return;
      }

      const submission = await createSubmission({
        challenge_id: challengeId,
        content,
        game_id: team ? Number(team.game_id) : undefined,
        team_id: team ? Number(team.id) : undefined,
      });
      if (!submission) return;
      setFlag("");
      toast.loading(t("submission:notifications.submitted.title"), {
        id: `submission-${submission.id}`,
        description: t("submission:notifications.submitted.description", {
          id: submission.id,
          title: submission.challenge_title,
        }),
      });
      add(submission);
    } catch (error) {
      await notifyApiError(error);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function showDebugResult(status: Status) {
    if (status === Status.Correct) {
      toast.success(t("submission:notifications.result.correct.title"), {
        description: t("submission:notifications.result.correct.description"),
      });
    } else if (status === Status.Incorrect) {
      toast.error(t("submission:notifications.result.incorrect.title"), {
        description: t("submission:notifications.result.incorrect.description"),
      });
    } else if (status === Status.Failed) {
      toast.error(t("submission:notifications.result.failed.title"), {
        description: t("submission:notifications.result.failed.description"),
      });
    } else if (status === Status.Cheat) {
      toast.error(t("submission:notifications.result.cheat.title"), {
        description: t("submission:notifications.result.cheat.description"),
      });
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {cheated && (
        <Typography
          className={cn([
            "text-xs",
            "text-error",
            "flex",
            "items-center",
            "gap-1.5",
          ])}
        >
          <LockIcon className={cn(["size-3.5"])} />
          {t("submission:cheated")}
        </Typography>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Field size="sm" className="min-w-0 flex-1 basis-36">
          <FieldIcon>{cheated ? <LockIcon /> : <FlagIcon />}</FieldIcon>
          <TextField
            aria-label={t("submission:flag")}
            placeholder={t("submission:flag")}
            value={flag}
            disabled={cheated}
            readOnly={pending}
            onChange={(e) => setFlag(e.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                (event.nativeEvent.isComposing ||
                  event.keyCode === 229 ||
                  event.repeat)
              ) {
                event.preventDefault();
              }
            }}
          />
        </Field>
        <Button
          type="submit"
          variant="solid"
          className="ml-auto max-sm:grow"
          disabled={disabled}
          loading={pending}
          icon={cheated ? <LockIcon /> : debug ? <BugIcon /> : <SendIcon />}
        >
          {t(
            debug
              ? "submission:actions.debug_submit"
              : "submission:actions.submit"
          )}
        </Button>
      </div>
    </form>
  );
}

export { SubmitSection };
