import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { TriangleAlertIcon, XIcon } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/utils";
import { avoidToastOverlap } from "@/utils/avoid-toast-overlap";
import { notifyApiError } from "@/utils/query";

type DialogProps = React.ComponentProps<typeof BaseDialog.Root>;
type DialogFormState = {
  dirty: boolean;
  pending: boolean;
  /** Opt in for edits. Creation dialogs show the indicator but close directly. */
  confirmDiscard?: boolean;
};

const DialogFormContext = React.createContext<{
  form: DialogFormState | null;
  discardOpen: boolean;
  setForm: (state: DialogFormState | null) => void;
} | null>(null);

function Dialog({ children, onOpenChange, actionsRef, ...props }: DialogProps) {
  const [form, setForm] = React.useState<DialogFormState | null>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const internalActions = React.useRef<BaseDialog.Root.Actions>(null);
  const actions = actionsRef ?? internalActions;
  const context = React.useMemo(
    () => ({ form, setForm, discardOpen }),
    [form, discardOpen]
  );

  return (
    <DialogFormContext.Provider value={context}>
      <BaseDialog.Root
        {...props}
        actionsRef={actions}
        onOpenChange={(open, details) => {
          if (!open && form?.pending) {
            details.cancel();
            return;
          }
          // The only dismissal that can skip the guard is a confirmed discard.
          const discarded =
            discardOpen && details.reason === "imperative-action";
          if (!open && form?.confirmDiscard && form.dirty && !discarded) {
            details.cancel();
            setDiscardOpen(true);
            return;
          }
          setDiscardOpen(false);
          onOpenChange?.(open, details);
        }}
      >
        {(payload) => (
          <>
            {typeof children === "function" ? children(payload) : children}
            {discardOpen && props.open !== false && (
              <DiscardChangesDialog
                onOpenChange={setDiscardOpen}
                onConfirm={() => actions.current?.close()}
              />
            )}
          </>
        )}
      </BaseDialog.Root>
    </DialogFormContext.Provider>
  );
}

function DialogTrigger(props: React.ComponentProps<typeof BaseDialog.Trigger>) {
  return <BaseDialog.Trigger data-slot="dialog-trigger" {...props} />;
}

type DialogContentProps = React.ComponentProps<typeof BaseDialog.Popup> & {
  size?: "default" | "wide" | "preview";
};

type DialogHeaderProps = Omit<React.ComponentProps<"div">, "title"> & {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  trailing?: React.ReactNode;
  showClose?: boolean;
  level?: "primary" | "info" | "success" | "warning" | "error";
  iconClassName?: string;
  titleClassName?: string;
  descriptionClassName?: string;
};

type DialogBodyProps = React.ComponentProps<"div">;
type DialogFooterProps = React.ComponentProps<"div">;

function DialogContent(props: DialogContentProps) {
  const {
    children,
    className,
    size = "default",
    onSubmitCapture,
    ...rest
  } = props;
  const popup = React.useRef<HTMLDivElement>(null);
  const context = React.useContext(DialogFormContext);
  const form = context?.form;
  const submitting = React.useRef(false);

  const sizeClass = {
    default: "max-w-xl",
    wide: "max-w-2xl",
    preview: "max-w-5xl",
  }[size];

  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay forceRender />
      <BaseDialog.Popup
        ref={popup}
        inert={context?.discardOpen}
        aria-hidden={context?.discardOpen || undefined}
        initialFocus={(type) => {
          if (
            type === "touch" ||
            !popup.current?.querySelector(
              "[data-slot=dialog-footer][data-form]"
            )
          )
            return true;
          return (
            popup.current.querySelector<HTMLElement>(
              "[data-slot=dialog-body] :is(input:not([type=hidden]):not([type=radio]), input:checked, textarea):enabled:not([readonly]), [data-slot=dialog-body] [contenteditable=true]"
            ) ?? true
          );
        }}
        onSubmitCapture={(event) => {
          if (form?.pending || submitting.current) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          if (form) {
            // React may not have committed isSubmitting yet on a second submit.
            submitting.current = true;
            queueMicrotask(() => {
              submitting.current = false;
            });
          }
          onSubmitCapture?.(event);
        }}
        data-slot="dialog-content"
        className={cn([
          "data-open:animate-in",
          "data-closed:animate-out",
          "data-closed:fade-out-0",
          "data-open:fade-in-0",
          "data-closed:zoom-out-95",
          "data-open:zoom-in-95",
          "outline-hidden",
          "fixed",
          "top-1/2",
          "left-1/2",
          "z-50",
          "grid",
          "grid-cols-1",
          "max-h-[calc(100dvh-2rem)]",
          "[&>[data-slot=card]]:max-h-[calc(100dvh-2rem)]",
          "[@media(max-height:26rem)]:overflow-y-auto",
          form && "[@media(max-height:26rem)]:[&>[data-slot=card]]:max-h-none",
          "motion-reduce:animate-none!",
          "w-[calc(100%-2rem)]",
          sizeClass,
          "-translate-x-1/2",
          "-translate-y-1/2",
          "duration-200",
          className,
        ])}
        {...rest}
      >
        {children}
      </BaseDialog.Popup>
    </DialogPortal>
  );
}

function DialogTitle(props: React.ComponentProps<typeof BaseDialog.Title>) {
  return <BaseDialog.Title data-slot="dialog-header-title" {...props} />;
}

function DialogCloseButton({ className }: { className?: string }) {
  const { t } = useTranslation();
  const pending = React.useContext(DialogFormContext)?.form?.pending;
  return (
    <BaseDialog.Close
      disabled={pending}
      render={
        <Button
          square
          size="sm"
          className={cn("shrink-0 px-0 text-muted-foreground", className)}
          icon={<XIcon />}
          aria-label={t("common:actions.close")}
        />
      }
    />
  );
}

function DialogHeader(props: DialogHeaderProps) {
  const {
    title,
    description,
    icon,
    trailing,
    showClose = true,
    level = "primary",
    className,
    iconClassName,
    titleClassName,
    descriptionClassName,
    ...rest
  } = props;
  const { t } = useTranslation();
  const dirty = React.useContext(DialogFormContext)?.form?.dirty;
  const hasDescription =
    description !== undefined && description !== null && description !== "";

  const levelClass = {
    primary: "bg-primary/10 text-primary",
    info: "bg-info/10 text-info",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    error: "bg-error/10 text-error",
  }[level];

  return (
    <div
      data-slot="dialog-header"
      className={cn(
        [
          "flex",
          "min-w-0",
          "shrink-0",
          "wrap-anywhere",
          "gap-2 sm:gap-3.5",
          hasDescription ? "items-start" : "items-center",
        ],
        className
      )}
      {...rest}
    >
      {icon && (
        <div
          data-slot="dialog-header-icon"
          className={cn(
            [
              "flex",
              "size-10",
              "shrink-0",
              "items-center",
              "justify-center",
              "rounded-badge",
              "shadow-xs",
              levelClass,
              "[&_svg]:size-5",
            ],
            iconClassName
          )}
        >
          {icon}
        </div>
      )}
      <div
        data-slot="dialog-header-content"
        className={cn([
          "flex",
          "min-w-0",
          "flex-1",
          "flex-col",
          "gap-1",
          !hasDescription && "justify-center",
        ])}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <DialogTitle
            className={cn(
              "text-balance text-base font-semibold text-foreground",
              titleClassName
            )}
          >
            {title}
          </DialogTitle>
          {dirty && (
            <span
              role="status"
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <span
                className="size-1.5 rounded-full bg-warning"
                aria-hidden="true"
              />
              {t("common:dialog.unsaved")}
            </span>
          )}
        </div>
        {hasDescription && (
          <BaseDialog.Description
            data-slot="dialog-header-description"
            className={cn(
              ["text-sm", "text-muted-foreground"],
              descriptionClassName
            )}
          >
            {description}
          </BaseDialog.Description>
        )}
      </div>
      {trailing && (
        <div className="ml-auto shrink-0" data-slot="dialog-header-trailing">
          {trailing}
        </div>
      )}
      {showClose && <DialogCloseButton />}
    </div>
  );
}

function DialogBody({ className, ...props }: DialogBodyProps) {
  return (
    <div
      data-slot="dialog-body"
      className={cn([
        "flex",
        "min-h-0",
        "flex-1",
        "flex-col",
        "gap-5",
        "overflow-y-auto",
        "overscroll-contain",
        className,
      ])}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: DialogFooterProps) {
  const covered = React.useContext(DialogFormContext)?.discardOpen;
  return (
    <div
      ref={covered ? undefined : avoidToastOverlap}
      data-slot="dialog-footer"
      className={cn([
        "flex",
        "w-full",
        "shrink-0",
        "items-stretch",
        "flex-wrap",
        "[&>button]:h-auto",
        "[&>button]:min-h-10",
        "[&>button]:whitespace-normal",
        "[&>button]:wrap-anywhere",
        "gap-2",
        "[&>button]:flex-auto",
        className,
      ])}
      {...props}
    />
  );
}

function DialogFormFields({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const pending = React.useContext(DialogFormContext)?.form?.pending;
  return (
    <div
      data-slot="dialog-form-fields"
      inert={pending}
      className={cn(
        "-m-1.5 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-1.5",
        "[&>*]:shrink-0",
        className
      )}
      {...props}
    />
  );
}

function DialogFormFooter({
  dirty,
  pending,
  confirmDiscard = false,
  children,
  ...props
}: DialogFooterProps & DialogFormState) {
  const { t } = useTranslation();
  const setForm = React.useContext(DialogFormContext)?.setForm;
  React.useLayoutEffect(() => {
    setForm?.({ dirty, pending, confirmDiscard });
    return () => setForm?.(null);
  }, [setForm, dirty, pending, confirmDiscard]);

  return (
    <DialogFooter data-form="" {...props}>
      <BaseDialog.Close
        disabled={pending}
        render={<Button variant="outline" />}
      >
        {t("common:actions.cancel")}
      </BaseDialog.Close>
      {children}
    </DialogFooter>
  );
}

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void> | void;
  finalFocus?: DialogContentProps["finalFocus"];
  title: React.ReactNode;
  icon: React.ReactNode;
  children: React.ReactNode;
  confirmLabel: React.ReactNode;
  cancelLabel?: React.ReactNode;
  level: "error" | "warning";
  disabled?: boolean;
  trigger?: React.ReactElement;
};

function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  finalFocus,
  title,
  icon,
  children,
  confirmLabel,
  cancelLabel,
  level,
  disabled,
  trigger,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  const cancel = React.useRef<HTMLButtonElement>(null);
  const [pending, setPending] = React.useState(false);
  const confirming = React.useRef(false);

  React.useLayoutEffect(() => {
    if (open && !pending && document.activeElement === document.body) {
      cancel.current?.focus();
    }
  }, [open, pending]);

  async function confirm() {
    if (confirming.current || disabled) return;
    confirming.current = true;
    setPending(true);
    try {
      await onConfirm();
    } catch (error) {
      await notifyApiError(error);
    } finally {
      confirming.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (confirming.current) details.cancel();
        else onOpenChange(next);
      }}
    >
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent
        className="max-w-lg"
        initialFocus={cancel}
        finalFocus={finalFocus}
      >
        <Card className="flex min-w-0 flex-col gap-5 overflow-hidden rounded-elevated p-5 shadow-lg">
          <DialogHeader
            title={title}
            icon={icon}
            level={level}
            showClose={false}
          />
          <DialogBody className="wrap-anywhere text-sm">
            <BaseDialog.Description render={<div />}>
              {children}
            </BaseDialog.Description>
          </DialogBody>
          <DialogFooter>
            <BaseDialog.Close
              ref={cancel}
              disabled={pending}
              render={<Button variant="outline" />}
            >
              {cancelLabel ?? t("common:actions.cancel")}
            </BaseDialog.Close>
            <Button
              variant="solid"
              level={level}
              className="bg-[oklch(from_var(--color-button)_0.54_c_h)] hover:bg-[oklch(from_var(--color-button)_0.49_c_h)]"
              disabled={disabled}
              loading={pending}
              onClick={confirm}
            >
              {confirmLabel}
            </Button>
          </DialogFooter>
        </Card>
      </DialogContent>
    </Dialog>
  );
}

function DiscardChangesDialog({
  onOpenChange,
  onConfirm,
}: Pick<ConfirmDialogProps, "onOpenChange" | "onConfirm">) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
      title={t("common:dialog.discard_title")}
      icon={<TriangleAlertIcon />}
      level="error"
      cancelLabel={t("common:actions.keep_editing")}
      confirmLabel={t("common:actions.discard")}
    >
      {t("common:dialog.discard_message")}
    </ConfirmDialog>
  );
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof BaseDialog.Portal>) {
  return <BaseDialog.Portal data-slot="dialog-portal" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof BaseDialog.Backdrop>) {
  return (
    <BaseDialog.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        [
          "data-open:animate-in",
          "data-closed:animate-out",
          "data-closed:fade-out-0",
          "data-open:fade-in-0",
          "fixed",
          "inset-0",
          "z-50",
          "bg-black/80",
          "motion-reduce:animate-none!",
        ],
        className
      )}
      {...props}
    />
  );
}

export {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogFooter,
  DialogFormFields,
  DialogFormFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DiscardChangesDialog,
};
