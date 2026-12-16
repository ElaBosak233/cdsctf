import { useQuery } from "@tanstack/react-query";
import { StatusCodes } from "http-status-codes";
import { HTTPError } from "ky";
import { LoaderCircleIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { bindWithIdp, getIdp, loginWithIdp } from "@/api/idps";
import { Avatar } from "@/components/ui/avatar";
import { setAuthenticatedUser, useAuthStore } from "@/storages/auth";
import { cn } from "@/utils";
import {
  getApiErrorCode,
  notifyApiError,
  parseErrorResponse,
  parseRouteNumericId,
} from "@/utils/query";
import {
  clearIdpRedirect,
  getIdpRedirect,
  getPostLoginTarget,
  withRedirect,
} from "@/utils/redirect";

function searchParamsToRecord(searchParams: URLSearchParams) {
  const params: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (key !== "redirect") params[key] = value;
  }
  return params;
}

export default function Index() {
  const { idp_id } = useParams();
  const idpId = parseRouteNumericId(idp_id);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { status, user } = useAuthStore();
  const startedRef = useRef(false);

  const { t } = useTranslation();
  const { data: idp } = useQuery({
    queryKey: ["idp", idpId],
    queryFn: () => getIdp(idpId!).then((res) => res.idp),
    enabled: idpId != null,
  });

  useEffect(() => {
    if (
      idpId == null ||
      !idp ||
      !["authenticated", "anonymous"].includes(status) ||
      startedRef.current
    )
      return;

    startedRef.current = true;

    const resolvedIdpId = idpId;
    const redirect = getIdpRedirect(searchParams.get("redirect"));
    const params = searchParamsToRecord(searchParams);

    async function run() {
      try {
        if (user) {
          await bindWithIdp(resolvedIdpId, { params });
          toast.success(t("account:idp.bind.success"));
          navigate("/account/settings/idps", { replace: true });
          return;
        }

        const res = await loginWithIdp(resolvedIdpId, { params });

        if (res.requires_registration && res.pending_identity) {
          sessionStorage.setItem(
            "idp_pending_identity",
            JSON.stringify(res.pending_identity)
          );
          navigate(
            `/account/idps/${resolvedIdpId}/register${
              redirect !== "/"
                ? `?redirect=${encodeURIComponent(redirect)}`
                : ""
            }`,
            { replace: true }
          );
          return;
        }

        setAuthenticatedUser(res.user!);
        clearIdpRedirect();
        toast.success(t("account:idp.login.success"));
        navigate(await getPostLoginTarget(res.user!, redirect), {
          replace: true,
        });
      } catch (error) {
        if (error instanceof HTTPError) {
          const body = await parseErrorResponse(error);
          if (
            error.response.status === StatusCodes.FORBIDDEN &&
            getApiErrorCode(body) === "idp_registration_disabled"
          ) {
            toast.error(t("account:idp.login.registration_disabled.title"), {
              description: t(
                "account:idp.login.registration_disabled.description"
              ),
            });
          } else {
            await notifyApiError(error, {
              title: t("account:idp.login.error"),
            });
          }
          navigate(
            user
              ? "/account/settings/idps"
              : withRedirect("/account/login", redirect),
            {
              replace: true,
            }
          );
          clearIdpRedirect();
        } else {
          await notifyApiError(error, {
            title: t("account:idp.login.error"),
          });
        }
      }
    }

    run();
  }, [idpId, idp, navigate, searchParams, status, t, user]);

  return (
    <div
      className={cn([
        "flex",
        "flex-col",
        "flex-1",
        "items-center",
        "justify-center",
        "gap-5",
      ])}
    >
      {idp && (
        <div className={cn(["flex", "items-center", "gap-4"])}>
          <Avatar
            square
            className={cn(["size-24", "bg-transparent"])}
            src={idp.avatar_hash && `/api/media?hash=${idp.avatar_hash}`}
            fallback={idp.name?.charAt(0)}
          />
        </div>
      )}
      <LoaderCircleIcon
        className={cn(["size-8", "animate-spin", "text-primary"])}
      />
      <p className={cn(["text-sm", "text-muted-foreground"])}>
        {t("account:idp.login.verifying")}
      </p>
    </div>
  );
}
