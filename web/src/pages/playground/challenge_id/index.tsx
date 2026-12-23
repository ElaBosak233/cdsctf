import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  BookOpenIcon,
  ChevronLeftIcon,
  LightbulbIcon,
  NotebookPenIcon,
  NotepadTextIcon,
  RefreshCwIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { getChallenge } from "@/api/challenges/challenge_id";
import { Button } from "@/components/ui/button";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { MarkdownRender } from "@/components/ui/markdown-render";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Typography } from "@/components/ui/typography";
import { AttachmentSection } from "@/components/widgets/challenge-dialog/attachment-section";
import { Context as ChallengeDialogContext } from "@/components/widgets/challenge-dialog/context";
import { InstanceSection } from "@/components/widgets/challenge-dialog/instance-section";
import { SubmitSection } from "@/components/widgets/challenge-dialog/submit-section";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ChallengeView } from "@/models/challenge";
import { useConfigStore } from "@/storages/config";
import { getCategory } from "@/utils/category";
import { parseRouteNumericId } from "@/utils/query";
import { useReadingParams } from "../params";
import { NoteSection } from "./_blocks/note-section";
import { WriteupSection } from "./_blocks/writeup-section";
import { Context } from "./context";

function ReadingPane({ challenge }: { challenge: ChallengeView }) {
  const { t } = useTranslation();
  const [{ display, writeup_view }, setReading] = useReadingParams();
  const hasOfficial = challenge.has_writeup && !!challenge.writeup?.trim();
  const official = display === "writeup" && writeup_view === "writeup";
  const selected =
    display !== "writeup"
      ? "description"
      : official && hasOfficial
        ? "official"
        : "notes";
  useEffect(() => {
    if (official && !hasOfficial)
      void setReading({ writeup_view: null, note_id: null });
  }, [official, hasOfficial, setReading]);

  return (
    <Tabs
      className="min-h-0 flex-1 gap-4"
      value={selected}
      onValueChange={(value) =>
        void setReading({
          display: value === "description" ? null : "writeup",
          writeup_view: value === "official" ? "writeup" : null,
          note_id: null,
        })
      }
    >
      <TabsList fullWidth aria-label={challenge.title}>
        <TabsTrigger value="description">
          <BookOpenIcon className="@max-[22rem]/tabs:hidden" />
          {t("challenge:_")}
        </TabsTrigger>
        {hasOfficial && (
          <TabsTrigger value="official">
            <LightbulbIcon className="fill-warning/20 text-warning" />
            {t("common:writeup")}
          </TabsTrigger>
        )}
        <TabsTrigger value="notes">
          <NotepadTextIcon className="@max-[22rem]/tabs:hidden" />
          {t("challenge:reading.public_notes")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="description" className="min-h-0">
        <ScrollArea className="h-full overflow-hidden">
          <Typography className="wrap-anywhere pr-3 pb-6">
            <MarkdownRender src={challenge.description} />
          </Typography>
        </ScrollArea>
      </TabsContent>
      {hasOfficial && (
        <TabsContent value="official" className="flex min-h-0 flex-col">
          <WriteupSection />
        </TabsContent>
      )}
      <TabsContent value="notes" className="flex min-h-0 flex-col">
        <WriteupSection />
      </TabsContent>
    </Tabs>
  );
}

export default function Index() {
  const { t } = useTranslation();
  const { config } = useConfigStore();
  const { challenge_id } = useParams<{ challenge_id: string }>();
  const challengeId = parseRouteNumericId(challenge_id);
  const location = useLocation();
  const navigate = useNavigate();
  const fromPlayground = location.state?.fromPlayground === true;
  const reducedMotion = useReducedMotion();
  const [showEditor, setShowEditor] = useState(false);
  const mobile = useIsMobile();
  const {
    data: challenge,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["challenge", challengeId],
    queryFn: () => getChallenge({ id: challengeId! }),
    select: (response) => response.challenge,
    enabled: challengeId != null,
  });
  const category = getCategory(challenge?.category || 1);
  const CategoryIcon = category.icon!;
  function back() {
    // Tab changes replace this entry, so Back restores the original filtered list.
    if (fromPlayground) void navigate(-1);
    else void navigate("/playground", { replace: true });
  }

  return (
    <>
      <title>{`${challenge?.title ?? t("challenge:playground")} - ${config?.meta?.title}`}</title>
      <Context.Provider value={{ challenge }}>
        <ChallengeDialogContext.Provider
          value={{ challenge, team: undefined, debug: false }}
        >
          <motion.div
            data-playground=""
            className="flex h-(--app-content-height) min-h-0 min-w-0 flex-col overflow-hidden md:p-6"
            initial={reducedMotion ? false : { y: 8 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
          >
            <ResizablePanelGroup
              orientation="horizontal"
              disabled={mobile}
              className="min-h-0 flex-1 overflow-hidden bg-card max-md:[&>[data-mobile-hidden]]:hidden! md:rounded-elevated md:border md:shadow-lg"
            >
              <ResizablePanel
                defaultSize="48%"
                minSize={mobile ? 0 : "19rem"}
                data-mobile-hidden={showEditor || undefined}
              >
                <div className="relative flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4">
                  <header className="flex min-w-0 items-center gap-3">
                    <Button
                      size="sm"
                      square
                      className="shrink-0 px-0"
                      aria-label={t("challenge:reading.back")}
                      onClick={back}
                      icon={<ChevronLeftIcon />}
                    />
                    <span
                      aria-hidden="true"
                      className="flex size-10 shrink-0 items-center justify-center rounded-badge bg-(--badge-color)/10 text-(--badge-color)"
                      style={
                        {
                          "--badge-color": category.color,
                        } as React.CSSProperties
                      }
                    >
                      <CategoryIcon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h1 className="line-clamp-2 wrap-anywhere text-base font-semibold">
                        {challenge?.title}
                      </h1>
                      <p className="text-xs text-muted-foreground uppercase">
                        {category.name}
                      </p>
                    </div>
                    {challenge && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0 md:hidden"
                        onClick={() => setShowEditor(true)}
                        icon={<NotebookPenIcon />}
                      >
                        {t("common:note_editor.title")}
                      </Button>
                    )}
                  </header>
                  {challenge ? (
                    <>
                      <div className="flex min-h-64 flex-1 flex-col">
                        <ReadingPane challenge={challenge} />
                      </div>
                      {(challenge.has_attachment || challenge.has_instance) && (
                        <div className="flex max-h-48 shrink-0 flex-col gap-3 overflow-y-auto">
                          {challenge.has_attachment && <AttachmentSection />}
                          {challenge.has_instance && <InstanceSection />}
                        </div>
                      )}
                      <div className="flex shrink-0 flex-col gap-3">
                        <Separator />
                        <SubmitSection />
                      </div>
                    </>
                  ) : isLoading ? (
                    <LoadingOverlay loading />
                  ) : (
                    <div
                      role="alert"
                      className="m-auto flex flex-col items-center gap-3"
                    >
                      <span className="text-sm text-muted-foreground">
                        {t("challenge:errors.not_found")}
                      </span>
                      {challengeId != null && (
                        <Button
                          variant="outline"
                          icon={<RefreshCwIcon />}
                          onClick={() => void refetch()}
                        >
                          {t("common:actions.refresh")}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </ResizablePanel>
              <ResizableHandle withHandle className="max-md:hidden" />
              <ResizablePanel
                defaultSize="52%"
                minSize={mobile ? 0 : "19rem"}
                data-mobile-hidden={!showEditor || undefined}
              >
                <div className="flex h-full min-h-0 flex-col">
                  <div className="border-b p-2 md:hidden">
                    <Button
                      size="sm"
                      className="max-w-full"
                      onClick={() => setShowEditor(false)}
                      icon={<ChevronLeftIcon />}
                    >
                      <span className="truncate">{challenge?.title}</span>
                    </Button>
                  </div>
                  {challenge && <NoteSection key={challenge.id} />}
                </div>
              </ResizablePanel>
            </ResizablePanelGroup>
          </motion.div>
        </ChallengeDialogContext.Provider>
      </Context.Provider>
    </>
  );
}
