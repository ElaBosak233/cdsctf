import { hashKey } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";

type DraftKey = number | string | undefined;

/** Pass only editable fields, normalized exactly as they appear in the form. */
export function useFormDraft<T extends FieldValues>(
  { reset, formState }: Pick<UseFormReturn<T>, "reset" | "formState">,
  values: NoInfer<T> | undefined,
  key?: DraftKey
) {
  const { isDirty, isSubmitting } = formState;
  const [revision, setRevision] = useState(0);
  const [baseline, setBaseline] = useState<{
    key: DraftKey;
    source: string;
    saved: T;
  }>();
  // Incoming data can be rebuilt on every render. Compare by value, including dates.
  const source = hashKey([values]);
  const ready = !!baseline && key === baseline.key;
  const dirty = ready && isDirty;
  const changed = !!values && ready && source !== baseline.source;
  const conflict = changed && dirty && source !== hashKey([baseline.saved]);

  useEffect(() => {
    if (!values) return;
    if (ready && (!changed || isDirty || isSubmitting)) return;
    setBaseline({ key, source, saved: values });
    reset(values);
  }, [key, source, values, ready, changed, reset, isDirty, isSubmitting]);

  function commit(saved: T) {
    // The query may still contain the pre-save response until it refetches.
    setBaseline({ key, source, saved });
    reset(saved);
  }

  function discard() {
    if (!ready) return;
    // CodeMirror buffers external updates while typing. Drop that buffer and its undo history.
    setRevision((current) => current + 1);
    if (changed && values) commit(values);
    else reset(baseline.saved);
  }

  const resetKey = `${key ?? ""}:${revision}`;
  return { ready, dirty, conflict, commit, discard, resetKey };
}
