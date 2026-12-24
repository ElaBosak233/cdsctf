import { CableIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { EventConnection } from "@/api/management/games/game_id/events";
import { Badge } from "@/components/ui/badge";
import { PageTitle } from "@/components/ui/page-title";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/utils";
import { parseTimestamp } from "@/utils/time";

export function Connections({
  connections,
}: {
  connections: EventConnection[] | null;
}) {
  const { t, i18n } = useTranslation();
  const title = t("game:events.connections._");
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <PageTitle as="h2" icon={<CableIcon />}>
        {title}
        {connections && (
          <Badge className="ml-2 tabular-nums" variant="tonal">
            {connections.length}
          </Badge>
        )}
      </PageTitle>
      <ScrollArea className="min-w-0 overflow-hidden rounded-lg border shadow-xs">
        <Table
          className={cn(connections?.length && "min-w-[42rem]")}
          aria-label={title}
        >
          <TableHeader
            className={cn(
              "sticky top-0 bg-muted/95 backdrop-blur-sm",
              !connections?.length && "max-md:hidden"
            )}
          >
            <TableRow>
              <TableHead>{t("game:events.connections.client")}</TableHead>
              <TableHead>{t("game:events.connections.ip")}</TableHead>
              <TableHead>{t("game:events.connections.connected_at")}</TableHead>
              <TableHead>{t("game:events.types")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {connections?.length ? (
              connections.map((connection) => (
                <TableRow key={connection.id}>
                  <TableCell className="max-w-64 wrap-anywhere font-medium">
                    {connection.client || t("game:events.connections.unnamed")}
                  </TableCell>
                  <TableCell className="max-w-56 wrap-anywhere font-mono text-xs">
                    {connection.ip}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {parseTimestamp(connection.connected_at)?.toLocaleString(
                      i18n.language
                    ) ?? "—"}
                  </TableCell>
                  <TableCell>
                    {connection.types?.length ? (
                      <div className="flex flex-wrap gap-1">
                        {connection.types.map((type) => (
                          <Badge
                            key={type}
                            variant="outline"
                            className="font-mono"
                          >
                            {type}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      t("common:all")
                    )}
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="h-24 text-center text-muted-foreground"
                >
                  {connections == null
                    ? t("game:events.connections.unavailable")
                    : t("game:events.connections.empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </ScrollArea>
    </section>
  );
}
