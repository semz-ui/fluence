"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useToday } from "@/lib/today";
import { toUserError } from "@/lib/userError";
import { toToolCardVM, type ToolCardVM } from "../model/toolCard";
import { EMPTY_TOOL_FORM, toToolFormValues, type ToolFormValues } from "./useToolFormVM";
import { useNotice } from "@/lib/announce";

type Editor = { mode: "create" } | { mode: "edit"; toolId: Id<"tools"> };

export interface MyListingsVM {
  state: "loading" | "empty" | "ready";
  cards: ToolCardVM[];
  /** Polite status message for screen readers and sighted users ("Listing deleted"). */
  notice: string | null;

  openCreate: () => void;
  openEdit: (id: string) => void;
  form: null | {
    title: string;
    /** Undefined while the listing being edited is loading. */
    initial: ToolFormValues | undefined;
    toolId?: Id<"tools">;
    close: () => void;
    onSaved: (message: string) => void;
  };

  askDelete: (id: string) => void;
  confirmDelete: null | {
    toolName: string;
    busy: boolean;
    error: string | null;
    confirm: () => Promise<void>;
    cancel: () => void;
  };
}

export function useMyListingsVM(): MyListingsVM {
  const today = useToday();
  const tools = useQuery(api.presentation.tools.listMine, { today });
  const removeTool = useMutation(api.presentation.tools.remove);

  const [editor, setEditor] = useState<Editor | null>(null);
  const [deletingId, setDeletingId] = useState<Id<"tools"> | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useNotice();

  const editing = useQuery(
    api.presentation.tools.getForEdit,
    editor?.mode === "edit" ? { toolId: editor.toolId } : "skip",
  );

  const deleting = tools?.find((t) => t.id === deletingId) ?? null;

  return {
    state: tools === undefined ? "loading" : tools.length === 0 ? "empty" : "ready",
    cards: (tools ?? []).map(toToolCardVM),
    notice,

    openCreate: () => {
      setNotice(null);
      setEditor({ mode: "create" });
    },
    openEdit: (id) => {
      setNotice(null);
      setEditor({ mode: "edit", toolId: id as Id<"tools"> });
    },
    form: editor && {
      title: editor.mode === "create" ? "List a tool" : "Edit listing",
      initial: editor.mode === "create" ? EMPTY_TOOL_FORM : editing && toToolFormValues(editing),
      toolId: editor.mode === "edit" ? editor.toolId : undefined,
      close: () => setEditor(null),
      onSaved: (message) => {
        setEditor(null);
        setNotice(message);
      },
    },

    askDelete: (id) => {
      setNotice(null);
      setDeleteError(null);
      setDeletingId(id as Id<"tools">);
    },
    confirmDelete: deleting && {
      toolName: deleting.name,
      busy: deleteBusy,
      error: deleteError,
      confirm: async () => {
        setDeleteBusy(true);
        setDeleteError(null);
        try {
          await removeTool({ toolId: deleting.id });
          setDeletingId(null);
          setNotice(`"${deleting.name}" was deleted.`);
        } catch (error) {
          setDeleteError(toUserError(error).message);
        } finally {
          setDeleteBusy(false);
        }
      },
      cancel: () => setDeletingId(null),
    },
  };
}
