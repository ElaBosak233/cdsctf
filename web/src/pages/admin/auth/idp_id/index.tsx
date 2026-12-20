import { Navigate, useParams } from "react-router";
import { parseRouteNumericId } from "@/utils/query";

export default function LegacyLoginMethod() {
  const { idp_id } = useParams();
  const id = parseRouteNumericId(idp_id);
  return (
    <Navigate
      replace
      to={id == null ? "/admin/auth" : `/admin/auth?idp=${id}`}
    />
  );
}
