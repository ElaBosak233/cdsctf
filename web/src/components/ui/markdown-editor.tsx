import { type EditorView, Transaction } from "@uiw/react-codemirror";
import {
  BoldIcon,
  CodeIcon,
  HeadingIcon,
  ImageIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
} from "lucide-react";
import { nanoid } from "nanoid";
import type { ChangeEvent } from "react";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Editor, type EditorProps } from "@/components/ui/editor";
import { cn } from "@/utils";
import { uploadFile } from "@/utils/file";
import { notifyApiError } from "@/utils/query";

type MarkdownEditorProps = Omit<EditorProps, "lang"> & {
  toolbarClassName?: string;
};

const uploadMarkerPattern = /!\[Uploading\]\(upload:[\w-]{10}\)/g;

export function hasPendingImageUpload(content: string) {
  return content.search(uploadMarkerPattern) !== -1;
}

function replaceUploadMarker(view: EditorView, marker: string, insert: string) {
  // The user may have moved, copied or removed the marker during the upload.
  const ranges = [];
  for (const match of view.state.doc.toString().matchAll(uploadMarkerPattern)) {
    if (match[0] !== marker) continue;
    ranges.push({ from: match.index, to: match.index + marker.length });
  }
  if (!ranges.length) return;

  // Keep the image undoable without restoring a completed upload's marker.
  const remove = view.state.update({
    changes: ranges,
    annotations: Transaction.addToHistory.of(false),
  });
  if (!insert) return view.dispatch(remove);
  const replacements = view.state.changes(
    ranges.map((range) => ({ ...range, insert }))
  );
  const add = remove.state.update({
    userEvent: "input",
    changes: ranges.map(({ from }) => ({
      from: remove.changes.mapPos(from),
      insert,
    })),
    selection: view.state.selection.map(replacements),
  });
  view.dispatch([remove, add]);
}

function resolveMediaMarkdown(response: unknown): string | null {
  if (!response || typeof response !== "object") return null;

  const candidate = response as {
    hash?: string;
    url?: string;
    media?: { hash?: string; url?: string };
    data?: {
      hash?: string;
      url?: string;
      media?: { hash?: string; url?: string };
    };
  };

  const hash =
    candidate.hash ??
    candidate.media?.hash ??
    candidate.data?.hash ??
    candidate.data?.media?.hash;

  if (typeof hash === "string" && hash.length > 0) {
    return `![${hash}](/api/media?hash=${hash})`;
  }

  const url =
    candidate.url ??
    candidate.media?.url ??
    candidate.data?.url ??
    candidate.data?.media?.url;

  if (typeof url === "string" && url.length > 0) {
    return `![image](${url})`;
  }

  return null;
}

const toolbarItems = [
  {
    key: "heading",
    icon: <HeadingIcon />,
  },
  {
    key: "bold",
    icon: <BoldIcon />,
  },
  {
    key: "italic",
    icon: <ItalicIcon />,
  },
  {
    key: "list",
    icon: <ListIcon />,
  },
  {
    key: "ordered-list",
    icon: <ListOrderedIcon />,
  },
  {
    key: "code",
    icon: <CodeIcon />,
  },
  {
    key: "image",
    icon: <ImageIcon />,
  },
] as const;

function MarkdownEditor(props: MarkdownEditorProps) {
  const { value = "", onChange, className, toolbarClassName, ...rest } = props;
  const { t } = useTranslation();

  const viewRef = useRef<EditorView | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploads = useRef(new Set<string>());

  useEffect(() => {
    const active = uploads.current;
    return () => {
      for (const id of active) toast.dismiss(id);
      active.clear();
    };
  }, []);

  const insertAtCursor = useCallback(
    (text: string) => {
      const view = viewRef.current;
      if (view) {
        const { from, to } = view.state.selection.main;
        view.dispatch({
          userEvent: "input",
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        });
        return;
      }

      const source = value ?? "";
      const prefix = source.length > 0 && !source.endsWith("\n") ? "\n" : "";
      onChange?.(`${source}${prefix}${text}`);
    },
    [onChange, value]
  );

  const applyLinePrefix = useCallback(
    (prefix: string, mode: "heading" | "list" | "ordered") => {
      const view = viewRef.current;
      if (!view) {
        insertAtCursor(prefix);
        return;
      }

      const { from, to } = view.state.selection.main;
      const startLine = view.state.doc.lineAt(from);
      const endLine = view.state.doc.lineAt(to);
      const changes: { from: number; to: number; insert: string }[] = [];

      let index = 1;
      for (let lineNo = startLine.number; lineNo <= endLine.number; lineNo++) {
        const line = view.state.doc.line(lineNo);
        const lineText = line.text;
        const indent = lineText.match(/^\s*/)?.[0] ?? "";
        const rest = lineText.slice(indent.length);

        let next = rest;
        if (mode === "heading") {
          if (!rest.startsWith("# ")) {
            next = `# ${rest}`;
          }
        } else if (mode === "list") {
          if (!/^(?:[-*+]\s+)/.test(rest)) {
            next = `- ${rest}`;
          }
        } else {
          next = rest.replace(/^\d+\.\s+/, "");
          next = `${index}. ${next}`;
          index += 1;
        }

        changes.push({
          from: line.from,
          to: line.to,
          insert: `${indent}${next}`,
        });
      }

      view.dispatch({ changes });
    },
    [insertAtCursor]
  );

  const wrapSelection = useCallback(
    (left: string, right: string = left) => {
      const view = viewRef.current;
      if (!view) {
        insertAtCursor(`${left}${right}`);
        return;
      }

      const { from, to } = view.state.selection.main;
      if (from === to) {
        const insert = `${left}${right}`;
        view.dispatch({
          changes: { from, to, insert },
          selection: { anchor: from + left.length },
        });
        return;
      }

      const selected = view.state.doc.sliceString(from, to);
      const insert = `${left}${selected}${right}`;
      view.dispatch({
        changes: { from, to, insert },
        selection: {
          anchor: from + left.length,
          head: from + left.length + selected.length,
        },
      });
    },
    [insertAtCursor]
  );

  const handleImageClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const applyToolbarAction = useCallback(
    (key: (typeof toolbarItems)[number]["key"]) => {
      switch (key) {
        case "heading":
          applyLinePrefix("# ", "heading");
          return;
        case "list":
          applyLinePrefix("- ", "list");
          return;
        case "ordered-list":
          applyLinePrefix("1. ", "ordered");
          return;
        case "code":
          wrapSelection("`");
          return;
        case "bold":
          wrapSelection("**");
          return;
        case "italic":
          wrapSelection("*");
          return;
        case "image":
          handleImageClick();
          return;
      }
    },
    [applyLinePrefix, wrapSelection, handleImageClick]
  );

  const uploadAndInsert = useCallback(
    async (file: File) => {
      const view = viewRef.current;
      if (!view?.dom.isConnected) return;
      const key = nanoid(10);
      const id = `image-upload-${key}`;
      const marker = `![Uploading](upload:${key})`;
      const isCurrent = () => viewRef.current === view && view.dom.isConnected;
      insertAtCursor(marker);
      uploads.current.add(id);

      function showProgress({ percent }: { percent: number }) {
        if (!isCurrent()) return;
        toast.loading(
          t("common:editor.image_upload.progress", {
            percent: percent.toFixed(0),
          }),
          { id }
        );
      }

      try {
        showProgress({ percent: 0 });
        const res = await uploadFile("/api/media", [file], showProgress);
        if (!isCurrent()) return;
        const replacement = resolveMediaMarkdown(res);
        replaceUploadMarker(view, marker, replacement ?? "");
        if (!replacement) toast.error(t("common:editor.image_upload.error"));
      } catch (error) {
        if (!isCurrent()) return;
        replaceUploadMarker(view, marker, "");
        await notifyApiError(error, {
          title: t("common:editor.image_upload.error"),
        });
      } finally {
        if (uploads.current.delete(id)) toast.dismiss(id);
      }
    },
    [insertAtCursor, t]
  );

  const handleImageSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      toast.error(t("common:editor.image_upload.size_error.title"), {
        description: t("common:editor.image_upload.size_error.description"),
      });
      return;
    }

    await uploadAndInsert(file);
  };

  const handlePaste = useCallback(
    (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items || items.length === 0) return;

      const files: File[] = [];
      for (const item of items) {
        if (item.kind === "file") {
          const file = item.getAsFile();
          if (file?.type?.startsWith("image/")) {
            if (file.size > 10 * 1024 * 1024) continue;
            files.push(file);
          }
        }
      }

      if (files.length === 0) return;
      event.preventDefault();

      for (const file of files) void uploadAndInsert(file);
    },
    [uploadAndInsert]
  );

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dom.addEventListener("paste", handlePaste as EventListener);
    return () => {
      view.dom.removeEventListener("paste", handlePaste as EventListener);
    };
  }, [handlePaste]);

  return (
    <div className={cn(["relative", "w-full", "flex", "flex-col", className])}>
      <div
        className={cn([
          "flex",
          "items-center",
          "gap-1",
          "border-b",
          "bg-primary/20",
          "rounded-t-md",
          "p-1",
          toolbarClassName,
        ])}
      >
        {toolbarItems.map((item) => (
          <Button
            key={item.key}
            aria-label={t(`common:editor.toolbar.${item.key}`)}
            title={t(`common:editor.toolbar.${item.key}`)}
            className="px-0"
            size="sm"
            square
            variant="ghost"
            icon={item.icon}
            onClick={() => applyToolbarAction(item.key)}
          />
        ))}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageSelected}
      />
      <Editor
        lang="markdown"
        value={value}
        onChange={onChange}
        onCreateEditor={(view) => {
          viewRef.current = view;
        }}
        className={cn(["h-full", "rounded-b-md", "rounded-t-none", "flex-1"])}
        {...rest}
      />
    </div>
  );
}

export { MarkdownEditor, type MarkdownEditorProps };
