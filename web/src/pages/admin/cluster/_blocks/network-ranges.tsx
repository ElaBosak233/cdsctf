import {
  BanIcon,
  CircleCheckIcon,
  ListFilterIcon,
  NetworkIcon,
  PlusIcon,
  RotateCcwIcon,
  ShieldMinusIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckboxOption } from "@/components/ui/checkbox";
import { Field, FieldIcon } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Tag } from "@/components/ui/tag";
import { TextField } from "@/components/ui/text-field";
import type { NetworkPolicy } from "@/models/cluster";

const cidr = z.union([z.cidrv4(), z.cidrv6()]);
const ipv4 = z.ipv4();
const ipv6 = z.ipv6();

export function rangeDraft(
  entries: string[],
  input: string,
  allowHost = false
) {
  const additions = input
    .toLowerCase()
    .split(/[\s,，;；]+/)
    .filter(Boolean)
    .map((value) => {
      if (allowHost && ipv4.safeParse(value).success) return `${value}/32`;
      if (allowHost && ipv6.safeParse(value).success) return `${value}/128`;
      return value;
    });
  return {
    entries,
    input,
    invalid: additions.some((item) => !cidr.safeParse(item).success),
    merged: [...new Set([...entries, ...additions])],
  };
}

type EditorProps = {
  draft: ReturnType<typeof rangeDraft>;
  disabled: boolean;
  attempted: boolean;
  onChange: (entries: string[], input: string) => void;
  onInvalid: () => void;
};

export function RangeEditor({
  draft,
  disabled,
  attempted,
  onChange,
  onInvalid,
  partialExceptions,
}: EditorProps & { partialExceptions?: string[] }) {
  const { t } = useTranslation("cluster", { keyPrefix: "network" });
  const { t: common } = useTranslation("common");
  const { entries, input, invalid, merged } = draft;
  const exceptions = partialExceptions !== undefined;
  const tags = partialExceptions ?? entries;
  const id = exceptions ? "network-exceptions" : "network-custom";
  const Icon = exceptions ? CircleCheckIcon : BanIcon;
  const add = () => {
    if (invalid) onInvalid();
    else onChange(merged, "");
  };
  return (
    <div className="space-y-2">
      <Label optional htmlFor={id} className="flex items-center gap-2">
        {exceptions ? (
          <ShieldMinusIcon className="size-4" />
        ) : (
          <ListFilterIcon className="size-4" />
        )}
        {t(exceptions ? "exceptions" : "custom")}
      </Label>
      <div className="flex items-center gap-2">
        <Field size="sm" disabled={disabled} className="min-w-0 flex-1">
          <FieldIcon>
            <Icon />
          </FieldIcon>
          <TextField
            id={id}
            className="font-mono"
            placeholder={exceptions ? "10.20.30.40" : "IPv4 / IPv6 CIDR"}
            spellCheck={false}
            value={input}
            aria-invalid={attempted && invalid}
            aria-describedby={`${id}-help`}
            aria-errormessage={attempted && invalid ? `${id}-error` : undefined}
            onChange={(event) => onChange(entries, event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                add();
              }
            }}
          />
        </Field>
        <Button
          variant="tonal"
          icon={<PlusIcon />}
          disabled={disabled || !input.trim()}
          onClick={add}
        >
          {common("actions.add")}
        </Button>
      </div>
      <p id={`${id}-help`} className="text-muted-foreground">
        {t(exceptions ? "exceptions_help" : "custom_help")}
      </p>
      {!exceptions && attempted && invalid && (
        <p id={`${id}-error`} role="alert" className="text-error">
          {t("invalid")}
        </p>
      )}
      {!exceptions && merged.some((range) => range.endsWith("/0")) && (
        <p role="status" className="text-warning">
          {t("block_family")}
        </p>
      )}
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {tags.map((range) => (
            <li key={range} className="min-w-0 max-w-full">
              <Tag
                disabled={disabled}
                removeLabel={`${common("actions.delete")} ${range}`}
                onRemove={() =>
                  onChange(
                    entries.filter((entry) => entry !== range),
                    input
                  )
                }
              >
                <code>{range}</code>
              </Tag>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProtectedRanges({
  policy,
  ...editor
}: EditorProps & { policy: NetworkPolicy }) {
  const { t } = useTranslation("cluster", { keyPrefix: "network" });
  const { entries, input } = editor.draft;
  const active = policy.fixed.filter(
    (range) => !entries.includes(range)
  ).length;
  // Whole-range exceptions are already represented by unchecked options.
  const partialExceptions = entries.filter(
    (range) => !policy.fixed.includes(range)
  );
  return (
    <Accordion className="divide-y border-y">
      <AccordionItem>
        <AccordionTrigger>
          <span className="flex flex-wrap items-center gap-2">
            <ShieldMinusIcon className="size-4" />
            {t("fixed")}
            <Badge variant="tonal" className="font-mono">
              {active}/{policy.fixed.length}
            </Badge>
            {partialExceptions.length > 0 && (
              <span className="text-muted-foreground text-xs">
                {t("exception_count", { count: partialExceptions.length })}
              </span>
            )}
          </span>
        </AccordionTrigger>
        <AccordionContent className="space-y-4">
          <p className="text-muted-foreground">{t("fixed_help")}</p>
          <div className="flex flex-wrap gap-2">
            {policy.fixed.map((range) => (
              <CheckboxOption
                key={range}
                className="font-mono text-xs"
                checked={!entries.includes(range)}
                disabled={editor.disabled}
                onCheckedChange={(checked) =>
                  editor.onChange(
                    checked
                      ? entries.filter((s) => s !== range)
                      : [...entries, range],
                    input
                  )
                }
              >
                {range}
              </CheckboxOption>
            ))}
          </div>
          <RangeEditor {...editor} partialExceptions={partialExceptions} />
          {(entries.length > 0 || input) && (
            <Button
              variant="outline"
              size="sm"
              icon={<RotateCcwIcon />}
              disabled={editor.disabled}
              onClick={() => editor.onChange([], "")}
            >
              {t("reset_builtin")}
            </Button>
          )}
        </AccordionContent>
        {editor.attempted && editor.draft.invalid && (
          <p
            id="network-exceptions-error"
            role="alert"
            className="pb-4 text-error"
          >
            {t("invalid_exception")}
          </p>
        )}
      </AccordionItem>
      <AccordionItem>
        <AccordionTrigger>
          <span className="flex items-center gap-2">
            <NetworkIcon className="size-4 shrink-0" />
            {t("discovered")}
            <Badge variant="tonal" className="font-mono">
              {policy.discovered.length}
            </Badge>
          </span>
        </AccordionTrigger>
        <AccordionContent className="space-y-3">
          <p className="text-muted-foreground">{t("discovered_help")}</p>
          {policy.discovered.length ? (
            <ul className="flex flex-wrap gap-2">
              {policy.discovered.map((range) => (
                <li key={range} className="min-w-0 max-w-full">
                  <Tag>
                    <code>{range}</code>
                  </Tag>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("no_ranges")}</p>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
