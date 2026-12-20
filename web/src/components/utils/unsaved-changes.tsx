import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import { type BlockerFunction, useBlocker } from "react-router";
import { toast } from "sonner";
import { DiscardChangesDialog } from "@/components/ui/dialog";

const RegisterDraft = createContext<(pending: boolean) => () => void>(
  () => () => {}
);

function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

// React Router supports one blocker per router. Keep all active editors behind it.
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const drafts = useRef(new Set<{ pending: boolean }>());
  const register = useCallback((pending: boolean) => {
    const entry = { pending };
    drafts.current.add(entry);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      drafts.current.delete(entry);
      if (!drafts.current.size) {
        window.removeEventListener("beforeunload", beforeUnload);
      }
    };
  }, []);
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      drafts.current.size > 0 &&
      currentLocation.pathname !== nextLocation.pathname,
    []
  );
  const blocker = useBlocker(shouldBlock);
  const pending =
    blocker.state === "blocked" &&
    [...drafts.current].some((entry) => entry.pending);

  useEffect(() => {
    if (pending && blocker.state === "blocked") {
      blocker.reset();
      toast.info(t("common:form.saving"));
    }
  }, [blocker, pending, t]);

  return (
    <RegisterDraft.Provider value={register}>
      {children}
      {blocker.state === "blocked" && !pending && (
        <DiscardChangesDialog
          onOpenChange={(open) => {
            if (!open) blocker.reset();
          }}
          onConfirm={blocker.proceed}
        />
      )}
    </RegisterDraft.Provider>
  );
}

export function useUnsavedChanges(dirty: boolean, pending: boolean) {
  const register = useContext(RegisterDraft);
  useLayoutEffect(() => {
    if (dirty) return register(pending);
  }, [dirty, pending, register]);
}
