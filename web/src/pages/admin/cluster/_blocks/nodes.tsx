import { CheckIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type ColumnDef,
  flexRender,
  useDataTable,
} from "@/hooks/use-data-table";
import type { ClusterNode } from "@/models/cluster";
import { cn } from "@/utils";
import {
  InstanceCount,
  isController,
  NodeRoles,
  NodeStatus,
} from "./node-details";

type NodesProps = {
  nodes: ClusterNode[];
  selected: ClusterNode;
  onSelect: (name: string) => void;
};

export function NodeTable({ nodes, selected, onSelect }: NodesProps) {
  const { t } = useTranslation("cluster", { keyPrefix: "overview" });
  const columns = useMemo<ColumnDef<ClusterNode>[]>(
    () => [
      {
        id: "name",
        header: () => t("node"),
        cell: ({ row }) => (
          <Button
            variant="link"
            className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal p-0 text-left"
            aria-pressed={row.getIsSelected()}
            onClick={() => row.toggleSelected(true)}
          >
            <span className="flex max-w-full items-center gap-1.5">
              <span className="min-w-0 wrap-anywhere font-mono font-semibold">
                {row.original.name}
              </span>
              <CheckIcon
                aria-hidden="true"
                className={cn(!row.getIsSelected() && "invisible")}
              />
            </span>
            <span className="wrap-anywhere font-normal text-muted-foreground text-xs">
              <NodeRoles node={row.original} />
            </span>
          </Button>
        ),
      },
      {
        id: "status",
        header: () => t("status"),
        cell: ({ row }) => <NodeStatus ready={row.original.ready} />,
      },
      {
        id: "architecture",
        header: () => t("architecture"),
        cell: ({ row }) => (
          <span className="font-mono">{row.original.architecture ?? "—"}</span>
        ),
      },
      {
        id: "instances",
        header: () => t("instances"),
        cell: ({ row }) => <InstanceCount node={row.original} />,
      },
    ],
    [t]
  );
  const rowSelection = { [selected.name]: true } as const;
  const table = useDataTable<ClusterNode>({
    data: nodes,
    columns,
    getRowId: (node) => node.name,
    manualPagination: true,
    enableMultiRowSelection: false,
    state: { rowSelection },
    onRowSelectionChange: (update) => {
      const next = typeof update === "function" ? update(rowSelection) : update;
      const [name] = Object.keys(next);
      if (name) onSelect(name);
    },
  });

  return (
    <ScrollArea className="min-w-0 w-full max-w-full overflow-hidden rounded-lg border shadow-sm ring-1 ring-border/50 max-lg:max-h-96 lg:flex-1 lg:[contain:size] max-lg:[&>[data-slot=scroll-area-viewport]]:max-h-96">
      <Table className="w-full min-w-164 table-fixed text-foreground">
        <TableHeader className="sticky top-0 z-2 border-b bg-muted/80 backdrop-blur-sm">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn(
                    "bg-muted/95",
                    header.column.id === "status" && "w-32",
                    header.column.id === "architecture" && "w-40",
                    header.column.id === "instances" && "w-48 text-right"
                  )}
                >
                  {!header.isPlaceholder &&
                    flexRender(
                      header.column.columnDef.header,
                      header.getContext()
                    )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow
              key={row.id}
              className="group transition-colors hover:bg-transparent"
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={cn(
                    "py-3 transition-colors group-hover:bg-muted/50",
                    cell.column.id === "instances" && "text-right"
                  )}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ScrollArea>
  );
}

function ServerRack({ node }: { node: ClusterNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 72 50"
      className="!h-11 !w-16 stroke-foreground/50"
      strokeWidth=".85"
      strokeLinejoin="round"
    >
      {[19, 9, 0].map((y) => (
        <g key={y} transform={`translate(2 ${y})`}>
          <path d="M1 12L17 2H66L50 12Z" className="fill-muted" />
          <path d="M50 12L66 2V11L50 21Z" className="fill-border" />
          <rect
            x="1"
            y="12"
            width="49"
            height="9"
            rx="1.5"
            className="fill-card"
          />
          <path
            d="M6 15v3m3-3v3m3-3v3m3-3v3m3-3v3m3-3v3"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <circle
            cx="44"
            cy="16.5"
            r="1.6"
            className={cn(
              "stroke-none",
              node.ready === null
                ? "fill-muted-foreground"
                : node.ready
                  ? "fill-success"
                  : "fill-error"
            )}
          />
          <circle
            cx="38"
            cy="16.5"
            r="1.6"
            className="fill-muted-foreground/40 stroke-none"
          />
          {y === 0 && (
            <path
              d="M23 5h23l-6 4H17Z"
              className={cn(
                "stroke-none",
                isController(node) ? "fill-info" : "fill-border"
              )}
            />
          )}
        </g>
      ))}
    </svg>
  );
}

export function NodeTopology({ nodes, selected, onSelect }: NodesProps) {
  const { t } = useTranslation("cluster", { keyPrefix: "overview" });
  const controllers = nodes.filter(isController);
  const others = nodes.filter((node) => !isController(node));
  const groups = [controllers, others].filter((group) => group.length);
  const largest = Math.max(controllers.length, others.length);
  const compact = largest > 4;
  // The shared rail groups nodes by role. Don't infer a control plane when labels are absent.
  return (
    <ScrollArea className="max-h-96 [&>[data-slot=scroll-area-viewport]]:max-h-96">
      <div className="flex flex-col gap-2 p-1 @min-[30rem]:gap-0">
        {groups.map((group, index) => {
          const upper = index === 0 && groups.length === 2;
          const bus = !compact && nodes.length > 1;
          return (
            <div
              key={group[0].name}
              className={cn(
                "relative flex flex-col gap-2",
                !upper &&
                  nodes.length > 1 &&
                  "ml-2 border-primary/25 border-l pl-3",
                !compact &&
                  "@min-[30rem]:ml-0 @min-[30rem]:flex-row @min-[30rem]:justify-center @min-[30rem]:gap-0 @min-[30rem]:border-l-0 @min-[30rem]:pl-0"
              )}
            >
              {bus && !upper && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 hidden h-px bg-primary/25 @min-[30rem]:block"
                  style={{ insetInline: `${50 / largest}%` }}
                />
              )}
              {group.map((node) => (
                <div
                  key={node.name}
                  className="relative flex min-w-0 flex-1 flex-col items-center px-1"
                >
                  {!upper && nodes.length > 1 && (
                    <span
                      className={cn(
                        "absolute top-1/2 -left-3 h-px w-3 bg-primary/25",
                        !compact && "@min-[30rem]:hidden"
                      )}
                    />
                  )}
                  {bus && (
                    <span
                      className={cn(
                        "hidden h-5 w-px bg-primary/25 @min-[30rem]:block",
                        upper && "order-last grow"
                      )}
                    />
                  )}
                  <Button
                    aria-pressed={node === selected}
                    onClick={() => onSelect(node.name)}
                    variant={node === selected ? "tonal" : "ghost"}
                    className={cn(
                      "h-auto w-full max-w-full justify-start gap-3 whitespace-normal rounded-lg border border-transparent px-2 py-3 text-left",
                      node === selected && "border-primary/35",
                      !compact &&
                        "@min-[30rem]:max-w-72 @min-[30rem]:justify-center",
                      !compact &&
                        group.length > 1 &&
                        "@min-[30rem]:flex-col @min-[30rem]:justify-start @min-[30rem]:gap-2 @min-[30rem]:text-center"
                    )}
                  >
                    <ServerRack node={node} />
                    <span className="block min-w-0 space-y-1">
                      <span className="block wrap-anywhere font-mono font-semibold">
                        {node.name}
                      </span>
                      <span className="block wrap-anywhere font-normal text-muted-foreground text-xs">
                        {node.roles.length > 0 && (
                          <>
                            <NodeRoles node={node} /> ·{" "}
                          </>
                        )}
                        <span className="font-mono">
                          {node.architecture ?? "—"}
                        </span>
                      </span>
                      {node.ready !== true && (
                        <span
                          className={cn(
                            "block text-xs",
                            node.ready === false
                              ? "text-error"
                              : "text-muted-foreground"
                          )}
                        >
                          {node.ready === false ? t("not_ready") : t("unknown")}
                        </span>
                      )}
                      <InstanceCount node={node} />
                    </span>
                  </Button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </ScrollArea>
  );
}
