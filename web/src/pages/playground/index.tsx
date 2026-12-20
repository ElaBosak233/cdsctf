import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  LibraryIcon,
  ListOrderedIcon,
  PackageOpenIcon,
  SearchIcon,
  TagIcon,
  TypeIcon,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigationType } from "react-router";
import {
  type ListChallengesRequest,
  listChallenges,
  queryChallengeStatus,
} from "@/api/challenges";
import { Button } from "@/components/ui/button";
import { Field, FieldIcon } from "@/components/ui/field";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { ChallengeCard } from "@/components/widgets/challenge-card";
import type { ChallengeSummary } from "@/models/challenge";
import { useAuthStore } from "@/storages/auth";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { categories } from "@/utils/category";
import { usePlaygroundFilters } from "./params";

function usePlaygroundChallengeQuery(params: ListChallengesRequest) {
  return useQuery({
    queryKey: ["playground", params],
    queryFn: () => listChallenges(params),
    select: (response) => ({
      challenges: response.challenges || [],
      total: response.total || 0,
    }),
    placeholderData: keepPreviousData,
  });
}

function useChallengeStatusQuery(
  challenges: ChallengeSummary[] | undefined,
  userId?: number
) {
  return useQuery({
    queryKey: ["challenge_status", challenges?.map((c) => c.id), userId],
    queryFn: () =>
      queryChallengeStatus({
        challenge_ids: challenges?.map((challenge) => challenge.id!) || [],
        user_id: userId,
      }),
    select: (response) => response.statuses || {},
    enabled: !!challenges?.length && !!userId,
  });
}

export default function Index() {
  const user = useAuthStore((state) => state.user);
  const { config } = useConfigStore();
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const { key } = useLocation();
  const navigation = useNavigationType();
  const [applied, setFilters] = usePlaygroundFilters();
  const { category, page, size } = applied;
  const [title, setTitle] = useState(applied.title);
  const [tag, setTag] = useState(applied.tag);
  const setCategory = (category: string | null) =>
    setFilters({ category, title, tag, page: 1 });
  const setSize = (size: number) => setFilters({ size, title, tag, page: 1 });

  const {
    data: { challenges, total } = { challenges: [], total: 0 },
    isLoading: isChallengeFetching,
    isPlaceholderData,
    refetch,
  } = usePlaygroundChallengeQuery({
    page,
    size,
    category: category !== "all" ? Number(category) : undefined,
    title: applied.title || undefined,
    tag: applied.tag || undefined,
    sorts: "-created_at",
  });

  const { data: challengeStatus, isLoading: isChallengeStatusFetching } =
    useChallengeStatusQuery(challenges, user?.id);

  const loading =
    isChallengeFetching || isChallengeStatusFetching || isPlaceholderData;
  const grid = useRef<HTMLDivElement>(null);
  const positionKey = `playground:scroll:${key}`;
  const restored = useRef(false);

  // The app scrolls inside a ScrollArea. Restore only after the cards exist.
  useLayoutEffect(() => {
    if (
      navigation !== "POP" ||
      restored.current ||
      isChallengeFetching ||
      isPlaceholderData
    )
      return;
    restored.current = true;
    const viewport = grid.current?.closest("[data-slot=scroll-area-viewport]");
    const top = sessionStorage.getItem(positionKey);
    if (viewport && top !== null) viewport.scrollTop = Number(top);
  }, [navigation, positionKey, isChallengeFetching, isPlaceholderData]);

  function rememberPosition() {
    const viewport = grid.current?.closest("[data-slot=scroll-area-viewport]");
    if (viewport)
      sessionStorage.setItem(positionKey, String(viewport.scrollTop));
  }

  return (
    <>
      <title>{`${t("challenge:playground")} - ${config?.meta?.title}`}</title>
      <div
        data-playground=""
        className={cn([
          "flex-1",
          "p-4",
          "sm:p-7",
          "mx-auto",
          "w-full",
          "max-w-360",
          "flex",
          "flex-col",
          "gap-5",
          "sm:gap-7",
        ])}
      >
        <div className={cn(["flex", "items-center", "gap-2", "sm:gap-3"])}>
          <Field className={cn(["flex-1"])}>
            <FieldIcon>
              <TypeIcon />
            </FieldIcon>
            <TextField
              placeholder={t("challenge:search.title")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Button
            size={"lg"}
            className={cn(["h-12"])}
            icon={<SearchIcon />}
            variant={"solid"}
            onClick={() => {
              if (applied.title === title && applied.tag === tag)
                void refetch();
              else void setFilters({ title, tag, page: 1 });
            }}
          >
            {t("common:search")}
          </Button>
        </div>
        <div
          className={cn([
            "flex",
            "flex-wrap",
            "items-center",
            "justify-center",
            "gap-4",
          ])}
        >
          <Pagination
            size={"sm"}
            total={Math.ceil(total / size)}
            value={page}
            onChange={(page) => void setFilters({ page, title, tag })}
          />
          <div
            className={cn([
              "hidden",
              "md:flex",
              "gap-5",
              "flex-1",
              "justify-end",
            ])}
          >
            <Field size={"sm"} className={cn(["w-48"])}>
              <FieldIcon>
                <TagIcon />
              </FieldIcon>
              <TextField
                placeholder={t("challenge:search.tag")}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              />
            </Field>
            <Field size={"sm"} className={cn(["w-48"])}>
              <FieldIcon>
                <LibraryIcon />
              </FieldIcon>
              <Select
                value={category}
                onValueChange={(value) => setCategory(value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[
                    {
                      value: "all",
                      content: (
                        <div className={cn(["flex", "gap-2", "items-center"])}>
                          {t("common:all")}
                        </div>
                      ),
                    },
                    ...(categories || []).map((category) => {
                      const Icon = category.icon!;

                      return {
                        value: String(category?.id),
                        content: (
                          <div
                            className={cn(["flex", "gap-2", "items-center"])}
                          >
                            <Icon />
                            {category?.name?.toUpperCase()}
                          </div>
                        ),
                      };
                    }),
                  ].map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.content ?? option.value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field size={"sm"} className={cn(["w-48"])}>
              <FieldIcon>
                <ListOrderedIcon />
              </FieldIcon>
              <Select
                value={String(size)}
                onValueChange={(value) => setSize(Number(value))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 20, 40, 60].map((value) => (
                    <SelectItem key={value} value={String(value)}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div
            className={cn([
              "md:hidden",
              "grid",
              "grid-cols-1",
              "sm:grid-cols-3",
              "gap-3",
              "w-full",
            ])}
          >
            <Field size={"sm"} className={cn(["w-full"])}>
              <FieldIcon>
                <TagIcon />
              </FieldIcon>
              <TextField
                placeholder={t("challenge:search.tag")}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              />
            </Field>
            <Field size={"sm"} className={cn(["w-full"])}>
              <FieldIcon>
                <LibraryIcon />
              </FieldIcon>
              <Select
                value={category}
                onValueChange={(value) => setCategory(value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[
                    {
                      value: "all",
                      content: (
                        <div className={cn(["flex", "gap-2", "items-center"])}>
                          {t("common:all")}
                        </div>
                      ),
                    },
                    ...(categories || []).map((category) => {
                      const Icon = category.icon!;

                      return {
                        value: String(category?.id),
                        content: (
                          <div
                            className={cn(["flex", "gap-2", "items-center"])}
                          >
                            <Icon />
                            {category?.name?.toUpperCase()}
                          </div>
                        ),
                      };
                    }),
                  ].map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.content ?? option.value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field size={"sm"} className={cn(["w-full"])}>
              <FieldIcon>
                <ListOrderedIcon />
              </FieldIcon>
              <Select
                value={String(size)}
                onValueChange={(value) => setSize(Number(value))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 20, 40, 60].map((value) => (
                    <SelectItem key={value} value={String(value)}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </div>
        <div className={cn(["flex-1", "relative"])}>
          <LoadingOverlay loading={loading} />
          <motion.div
            ref={grid}
            initial={reducedMotion ? false : { y: -8 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className={cn([
              "grid",
              "w-full",
              "sm:grid-cols-2",
              "lg:grid-cols-3",
              "xl:grid-cols-4",
              "2xl:grid-cols-5",
              "gap-4",
            ])}
          >
            {challenges?.map((challenge) => (
              <ChallengeCard
                key={challenge.id}
                digest={challenge}
                status={challengeStatus?.[challenge.id!]}
                render={
                  <Link
                    to={`/playground/${challenge.id}`}
                    state={{ fromPlayground: true }}
                    onClick={rememberPosition}
                  />
                }
              />
            ))}
          </motion.div>
          {!challenges?.length && !loading && (
            <div
              className={cn([
                "absolute",
                "top-1/2",
                "left-1/2",
                "-translate-x-1/2",
                "-translate-y-1/2",
                "text-secondary-foreground",
                "flex",
                "flex-col",
                "flex-1",
                "justify-center",
                "items-center",
                "gap-3",
                "select-none",
              ])}
            >
              <PackageOpenIcon className={cn(["size-8", "opacity-50"])} />
              {t("challenge:empty")}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
