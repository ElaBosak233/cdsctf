import { useQueryClient } from "@tanstack/react-query";
import { PencilIcon, SaveIcon, ShieldCheckIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { updateConfig } from "@/api/management/configs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import type { BasicGrantPolicy } from "@/models/config";
import { cn } from "@/utils";
import { notifyApiError } from "@/utils/query";

const grants = ["immediate", "email_verification", "manual"] as const;

interface BasicGrantSettingsProps {
  policy: BasicGrantPolicy;
  emailEnabled: boolean;
  hasOpenProvider: boolean;
  disabled: boolean;
}

export function BasicGrantSettings({
  policy,
  emailEnabled,
  hasOpenProvider,
  disabled,
}: BasicGrantSettingsProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [draft, setDraft] = useState<BasicGrantPolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const verificationAvailable = emailEnabled || hasOpenProvider;
  const canSave =
    draft !== null &&
    draft !== policy &&
    (draft !== "email_verification" || verificationAvailable);

  async function save() {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const response = await updateConfig({
        auth: { basic_grant_policy: draft },
      });
      client.setQueryData(["admin", "config"], response);
      void client.invalidateQueries({ queryKey: ["configs"] });
      setDraft(null);
      toast.success(t("admin:auth.grant_saved"));
    } catch (error) {
      await notifyApiError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="min-w-0 bg-card/30 md:col-start-1 md:row-start-2 md:border-r md:px-4">
      <div className="flex items-center justify-between gap-2 border-t px-5 py-4 md:px-2 md:pt-5 md:pb-6 lg:pb-9">
        <div>
          <h2 className="font-medium text-muted-foreground text-xs">
            {t("admin:auth.basic_grant")}
          </h2>
          <p className="mt-1 font-medium text-sm">
            {t(`admin:auth.grant.${policy}._`)}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          square
          icon={<PencilIcon />}
          aria-label={t("admin:auth.edit_grant")}
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={() => setDraft(policy)}
        />
      </div>
      <Dialog
        open={draft !== null}
        onOpenChange={(open) => {
          if (!open && !saving) setDraft(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <Card className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-elevated shadow-lg">
            <DialogHeader
              className="p-5 pb-0"
              icon={<ShieldCheckIcon />}
              title={t("admin:auth.when")}
              description={t("admin:auth.grant_scope")}
              trailing={
                <Button
                  square
                  size="sm"
                  icon={<XIcon />}
                  aria-label={t("common:actions.close")}
                  disabled={saving}
                  onClick={() => setDraft(null)}
                />
              }
            />
            <DialogBody className="gap-3 overflow-y-auto p-5 pt-4">
              <fieldset className="grid gap-2.5" disabled={saving}>
                <legend className="sr-only">{t("admin:auth.when")}</legend>
                {grants.map((value) => {
                  const unavailable =
                    value === "email_verification" && !verificationAvailable;
                  return (
                    <label
                      key={value}
                      className={cn(
                        "flex items-start gap-3 rounded-lg border px-4 py-3.5 text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
                        unavailable
                          ? "cursor-not-allowed bg-muted/30 opacity-55"
                          : "cursor-pointer hover:bg-muted/50",
                        draft === value &&
                          "border-primary/60 bg-primary/5 hover:bg-primary/5"
                      )}
                    >
                      <input
                        type="radio"
                        name="basic-grant-policy"
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                        disabled={unavailable}
                        checked={draft === value}
                        value={value}
                        onChange={() => setDraft(value)}
                      />
                      <span>
                        <span className="block font-medium">
                          {t(`admin:auth.grant.${value}._`)}
                        </span>
                        <span className="mt-1 block text-muted-foreground">
                          {t(`admin:auth.grant.${value}.help`)}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
              {draft === "email_verification" && !emailEnabled && (
                <p role="alert" className="text-sm text-warning">
                  {t(
                    hasOpenProvider
                      ? "admin:auth.idp_mail_unavailable"
                      : "admin:auth.mail_unavailable"
                  )}
                </p>
              )}
            </DialogBody>
            <DialogFooter className="p-5 pt-0">
              <Button
                variant="solid"
                icon={<SaveIcon />}
                disabled={!canSave}
                loading={saving}
                onClick={save}
              >
                {t("common:actions.save")}
              </Button>
            </DialogFooter>
          </Card>
        </DialogContent>
      </Dialog>
    </section>
  );
}
