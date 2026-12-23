import { Navigate, useParams } from "react-router";

export default function WriteupRedirect() {
  const { game_id } = useParams();
  return <Navigate replace to={`/games/${game_id}/challenges?writeup=true`} />;
}
