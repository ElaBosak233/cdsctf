import { SaveIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DiscardChangesDialog } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { useUnsavedChanges } from "@/components/utils/unsaved-changes";
import { cn } from "@/utils";
import { avoidToastOverlap } from "@/utils/avoid-toast-overlap";

interface FormFooterProps {
  className?: string;
  children?: ReactNode;
}

export function FormFooter({ children, className }: FormFooterProps) {
  return (
    <div
      data-slot="form-footer"
      ref={avoidToastOverlap}
      className={cn("flex w-full shrink-0 flex-col gap-4", className)}
    >
      <Separator />
      {children}
    </div>
  );
}

interface FormActionsProps extends FormFooterProps {
  dirty: boolean;
  pending: boolean;
  disabled?: boolean;
  confirmDiscard?: boolean;
  conflict?: boolean;
  /** Override when multiple drafts share a page, or for a new entity. */
  guard?: boolean;
  onDiscard: () => void;
  onSave?: () => void;
}

export function FormActions({
  dirty,
  pending,
  disabled,
  confirmDiscard,
  conflict,
  guard = dirty,
  onDiscard,
  onSave,
  className,
  children,
}: FormActionsProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  useUnsavedChanges(guard, pending);

  return (
    <FormFooter className={className}>
      {children}
      <div
        data-slot="form-actions"
        className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-3"
      >
        <span
          role="status"
          className="me-auto flex items-center gap-2 text-sm text-muted-foreground empty:hidden"
        >
          {dirty && (
            <>
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full bg-warning"
              />
              {t(conflict ? "common:form.conflict" : "common:form.unsaved")}
            </>
          )}
        </span>
        <div className="flex flex-wrap justify-end gap-2">
          {dirty && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                confirmDiscard ? setConfirming(true) : onDiscard()
              }
            >
              {t("common:actions.discard")}
            </Button>
          )}
          <Button
            variant="solid"
            type={onSave ? "button" : "submit"}
            icon={<SaveIcon />}
            loading={pending}
            disabled={!dirty || disabled}
            onClick={onSave}
          >
            {t(pending ? "common:form.saving" : "common:actions.save")}
          </Button>
        </div>
        {confirming && (
          <DiscardChangesDialog
            onOpenChange={setConfirming}
            onConfirm={() => {
              setConfirming(false);
              onDiscard();
            }}
          />
        )}
      </div>
    </FormFooter>
  );
}
