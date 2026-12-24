import { ClipboardIcon, LinkIcon } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { CheckboxGroup, CheckboxOption } from "@/components/ui/checkbox";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block";
import { Field, FieldButton, FieldIcon } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { TextField } from "@/components/ui/text-field";
import { copyToClipboard } from "@/utils/clipboard";

const eventTypes = [
  "game.started",
  "game.paused",
  "game.resumed",
  "game.frozen",
  "game.ended",
  "challenge.released",
  "challenge.withdrawn",
  "challenge.updated",
  "challenge.blood_changed",
  "submission.correct",
  "notice.published",
  "notice.updated",
  "notice.deleted",
];

export function Endpoint({ gameId }: { gameId: number }) {
  const { t } = useTranslation();
  const id = useId();
  const [types, setTypes] = useState<string[]>([]);
  const base = `${window.location.origin}/api/games/${gameId}/events`;
  const endpoint = types.length ? `${base}?types=${types.join(",")}` : base;
  const command = `curl -N -H "Authorization: Bearer $CDS_EVENT_TOKEN" \\\n  '${endpoint}'`;

  async function copyEndpoint() {
    if (await copyToClipboard(endpoint)) {
      toast.success(t("game:events.endpoint.copied"));
    } else {
      toast.error(t("game:events.copy_error"));
    }
  }

  return (
    <section className="min-w-0">
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{t("game:events.endpoint._")}</Label>
        <Field size="sm">
          <FieldIcon>
            <LinkIcon />
          </FieldIcon>
          <TextField
            id={id}
            value={endpoint}
            className="font-mono"
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <FieldButton
            aria-label={t("game:events.endpoint.copy")}
            title={t("game:events.endpoint.copy")}
            icon={<ClipboardIcon />}
            onClick={copyEndpoint}
          />
        </Field>
      </div>
      <Accordion defaultValue={["types"]}>
        <AccordionItem value="types">
          <AccordionTrigger>
            <span className="flex flex-wrap items-center gap-2">
              {t("game:events.types")}
              <Badge variant="tonal">{types.length || t("common:all")}</Badge>
            </span>
          </AccordionTrigger>
          <AccordionContent className="space-y-3">
            <p className="text-muted-foreground">
              {t("game:events.filter_hint")}
            </p>
            <CheckboxGroup
              aria-label={t("game:events.types")}
              className="flex flex-wrap gap-2"
              value={types}
              onValueChange={setTypes}
            >
              {eventTypes.map((type) => (
                <CheckboxOption
                  key={type}
                  id={`${id}-${type}`}
                  value={type}
                  className="font-mono text-xs"
                >
                  {type}
                </CheckboxOption>
              ))}
            </CheckboxGroup>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      <CodeBlock>
        <CodeBlockHeader>
          <CodeBlockTitle>cURL</CodeBlockTitle>
          <CodeBlockActions>
            <CodeBlockCopyButton
              value={command}
              aria-label={t("game:events.endpoint.copy_command")}
              title={t("game:events.endpoint.copy_command")}
            />
          </CodeBlockActions>
        </CodeBlockHeader>
        <CodeBlockContent wrap>{command}</CodeBlockContent>
      </CodeBlock>
      <p className="mt-2 text-sm text-muted-foreground">
        {t("game:events.endpoint.hint")}
      </p>
    </section>
  );
}
