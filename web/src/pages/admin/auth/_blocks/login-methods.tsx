import {
  ChevronRightIcon,
  FingerprintPatternIcon,
  KeyRoundIcon,
  PlusCircleIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/utils";
import type { LoginMethod } from "./registration-rule";

function MethodIcon({ method }: { method: LoginMethod }) {
  return method.idp ? (
    <Avatar
      square
      className="size-9 border bg-card text-sm"
      src={
        method.idp.avatar_hash && `/api/media?hash=${method.idp.avatar_hash}`
      }
      fallback={method.name.charAt(0)}
    />
  ) : (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
      <KeyRoundIcon className="size-4" />
    </span>
  );
}

interface MethodSelectorProps {
  methods: LoginMethod[];
  selected: string;
  disabled: boolean;
  onSelect: (key: string) => void;
  onAdd: () => void;
}

export function MethodSelector({
  methods,
  selected,
  disabled,
  onSelect,
  onAdd,
}: MethodSelectorProps) {
  const { t } = useTranslation();
  function item(method: LoginMethod) {
    const active = method.key === selected;
    return (
      <Button
        key={method.key}
        aria-pressed={active}
        disabled={disabled}
        variant={active ? "tonal" : "ghost"}
        onClick={() => onSelect(method.key)}
        className={cn(
          "h-auto w-full justify-start gap-3 px-3 py-3 text-left",
          !active && "text-foreground"
        )}
      >
        <MethodIcon method={method} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{method.name}</span>
          <span className="mt-1 flex items-center gap-1.5 font-normal text-muted-foreground text-xs">
            {method.idp && !method.dirty && (
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  method.idp.enabled ? "bg-success" : "bg-muted-foreground/50"
                )}
              />
            )}
            <span className="truncate">
              {t(
                method.dirty
                  ? "common:form.unsaved"
                  : method.idp?.enabled === false
                    ? "admin:auth.inactive"
                    : method.allow
                      ? "admin:auth.summary.enabled"
                      : "admin:auth.summary.disabled"
              )}
            </span>
          </span>
        </span>
        {method.dirty ? (
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-warning"
          />
        ) : (
          active && <ChevronRightIcon />
        )}
      </Button>
    );
  }
  return (
    <>
      <aside
        aria-labelledby="login-methods-title"
        className="hidden min-w-0 border-r bg-card/30 px-4 py-5 md:block"
      >
        <PageTitle
          id="login-methods-title"
          compact
          className="mb-4"
          icon={<FingerprintPatternIcon />}
        >
          {t("admin:auth._")}
        </PageTitle>
        <h2 className="mb-2 px-3 font-medium text-muted-foreground text-xs">
          {t("admin:auth.builtin")}
        </h2>
        {item(methods[0])}
        <h2 className="mt-7 mb-2 px-3 font-medium text-muted-foreground text-xs">
          {t("admin:auth.external")}
        </h2>
        <Button
          variant="solid"
          icon={<PlusCircleIcon />}
          className="mb-2 w-full justify-start"
          onClick={onAdd}
          disabled={disabled}
        >
          {t("common:actions.add")}
        </Button>
        <div className="space-y-1">{methods.slice(1).map(item)}</div>
      </aside>
      <div className="flex items-center gap-3 border-b p-4 md:hidden">
        <Select disabled={disabled} value={selected} onValueChange={onSelect}>
          <SelectTrigger
            className="h-10 min-w-0"
            aria-label={t("admin:auth.method")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {methods.map((method) => (
              <SelectItem key={method.key} value={method.key}>
                <span className="truncate">{method.name}</span>
                {method.dirty && (
                  <span className="size-2 shrink-0 rounded-full bg-warning">
                    <span className="sr-only">{t("common:form.unsaved")}</span>
                  </span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="solid"
          icon={<PlusCircleIcon />}
          className="shrink-0"
          onClick={onAdd}
          disabled={disabled}
        >
          {t("common:actions.add")}
        </Button>
      </div>
    </>
  );
}
