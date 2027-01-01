"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { EditableToolDTO } from "@/convex/presentation/mappers";
import { TOOL_DESCRIPTION_MAX, TOOL_NAME_MAX } from "@/convex/domain/tool";
import { toUserError } from "@/lib/userError";
import { CATEGORY_OPTIONS, CONDITION_OPTIONS, type Category, type Condition } from "../model/labels";

export interface ToolFormValues {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
}

export const EMPTY_TOOL_FORM: ToolFormValues = { name: "", category: "power_tools", condition: "good", description: "" };

export function toToolFormValues(tool: EditableToolDTO): ToolFormValues {
  return { name: tool.name, category: tool.category, condition: tool.condition, description: tool.description };
}

type FieldName = keyof ToolFormValues;

export interface ToolFormVM {
  values: ToolFormValues;
  errors: Partial<Record<FieldName, string>>;
  formError: string | null;
  submitting: boolean;
  submitLabel: string;
  limits: { name: number; description: number };
  categoryOptions: typeof CATEGORY_OPTIONS;
  conditionOptions: typeof CONDITION_OPTIONS;
  setField: <K extends FieldName>(field: K, value: ToolFormValues[K]) => void;
  submit: (event: FormEvent) => Promise<void>;
}

/**
 * Create/edit form. The server is the source of truth for validation; the
 * quick client check only saves a round trip for an empty name. Server
 * errors with a `field` show next to that field; others show above the form.
 */
export function useToolFormVM(props: {
  initial: ToolFormValues;
  toolId?: Id<"tools">;
  onSaved: (message: string) => void;
}): ToolFormVM {
  const create = useMutation(api.presentation.tools.create);
  const update = useMutation(api.presentation.tools.update);

  const [values, setValues] = useState(props.initial);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  return {
    values,
    errors,
    formError,
    submitting,
    submitLabel: props.toolId ? "Save changes" : "List tool",
    limits: { name: TOOL_NAME_MAX, description: TOOL_DESCRIPTION_MAX },
    categoryOptions: CATEGORY_OPTIONS,
    conditionOptions: CONDITION_OPTIONS,

    setField: (field, value) => {
      setValues((v) => ({ ...v, [field]: value }));
      setErrors((e) => ({ ...e, [field]: undefined }));
    },

    submit: async (event) => {
      event.preventDefault();
      setFormError(null);
      if (values.name.trim() === "") {
        setErrors({ name: "Enter the tool's name." });
        return;
      }
      setSubmitting(true);
      try {
        if (props.toolId) {
          await update({ toolId: props.toolId, ...values });
          props.onSaved(`"${values.name.trim()}" was updated.`);
        } else {
          await create(values);
          props.onSaved(`"${values.name.trim()}" is now listed.`);
        }
      } catch (error) {
        const { message, field } = toUserError(error);
        if (field && field in values) setErrors({ [field]: message });
        else setFormError(message);
      } finally {
        setSubmitting(false);
      }
    },
  };
}
