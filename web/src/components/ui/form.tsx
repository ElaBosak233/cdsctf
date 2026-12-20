import { useRender } from "@base-ui/react/use-render";
import * as React from "react";
import {
  Controller,
  type ControllerProps,
  type FieldPath,
  type FieldValues,
  FormProvider,
  useFormContext,
  useFormState,
} from "react-hook-form";
import { Label } from "@/components/ui/label";
import { cn } from "@/utils";

const Form = FormProvider;

type FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> = {
  name: TName;
};

const FormFieldContext = React.createContext<FormFieldContextValue>(
  {} as FormFieldContextValue
);

const FormField = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  ...props
}: ControllerProps<TFieldValues, TName>) => {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
};

const useFormField = () => {
  const fieldContext = React.useContext(FormFieldContext);
  const itemContext = React.useContext(FormItemContext);
  const { getFieldState } = useFormContext();
  const formState = useFormState({ name: fieldContext.name });
  const fieldState = getFieldState(fieldContext.name, formState);

  if (!fieldContext) {
    throw new Error("useFormField should be used within <FormField>");
  }

  const { id } = itemContext;

  return {
    ...itemContext,
    name: fieldContext.name,
    formItemId: `${id}-form-item`,
    formDescriptionId: `${id}-form-item-description`,
    formMessageId: `${id}-form-item-message`,
    ...fieldState,
  };
};

type FormItemContextValue = {
  id: string;
  describedBy?: string;
  setDescription: (element: HTMLParagraphElement | null) => void;
  setMessage: (element: HTMLSpanElement | null) => void;
};

const FormItemContext = React.createContext<FormItemContextValue>(
  {} as FormItemContextValue
);

function FormItem({ className, ...props }: React.ComponentProps<"div">) {
  const id = React.useId();
  // Description and error content can mount independently, including after submit.
  const [description, setDescription] =
    React.useState<HTMLParagraphElement | null>(null);
  const [message, setMessage] = React.useState<HTMLSpanElement | null>(null);
  const describedBy =
    [description?.id, message?.id].filter(Boolean).join(" ") || undefined;

  return (
    <FormItemContext.Provider
      value={{ id, describedBy, setDescription, setMessage }}
    >
      <div
        data-slot="form-item"
        className={cn(["relative", "grid", "gap-1"], className)}
        {...props}
      />
    </FormItemContext.Provider>
  );
}

function FormLabel({
  className,
  ...props
}: React.ComponentProps<typeof Label>) {
  const { error, formItemId } = useFormField();

  return (
    <Label
      data-slot="form-label"
      data-error={!!error}
      className={cn(className)}
      htmlFor={formItemId}
      onClick={(event) => {
        // A contenteditable editor cannot be associated with a native label.
        if (event.currentTarget.control) return;
        document
          .getElementById(formItemId)
          ?.querySelector<HTMLElement>('[contenteditable="true"]')
          ?.focus();
      }}
      {...props}
    />
  );
}

function FormControl({
  children,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  const { error, formItemId, describedBy } = useFormField();

  const child = React.isValidElement(children) ? children : undefined;
  return useRender({
    defaultTagName: "div",
    render: render ?? child,
    props: {
      "data-slot": "form-control",
      id: formItemId,
      "aria-describedby": describedBy,
      "aria-invalid": !!error,
      ...props,
      children: child ? undefined : children,
    },
  });
}

function FormDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { formDescriptionId, setDescription } = useFormField();

  return (
    <p
      ref={setDescription}
      data-slot="form-description"
      id={formDescriptionId}
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

function FormMessage({ className, ...props }: React.ComponentProps<"span">) {
  const { error, formMessageId, setMessage } = useFormField();
  const body = error ? String(error?.message) : props.children;

  if (!body) {
    return null;
  }

  return (
    <span
      ref={setMessage}
      data-slot="form-message"
      role="alert"
      id={formMessageId}
      className={cn(
        "block wrap-anywhere text-sm text-[color-mix(in_oklab,var(--error)_76%,var(--foreground))]",
        className
      )}
      {...props}
    >
      {body}
    </span>
  );
}

export {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  useFormField,
};
