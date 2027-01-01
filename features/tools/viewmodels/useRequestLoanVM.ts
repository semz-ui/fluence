"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LOAN_MESSAGE_MAX } from "@/convex/domain/loan";
import { MAX_LOAN_DAYS } from "@/convex/domain/dateRange";
import { addDays, daysBetween, formatRange } from "@/lib/dates";
import { useToday } from "@/lib/today";
import { toUserError } from "@/lib/userError";

type Field = "startDate" | "endDate" | "message";

export interface RequestLoanVM {
  toolName: string;
  startDate: string;
  endDate: string;
  message: string;
  /** Bounds for the native date inputs. */
  minStart: string;
  maxEnd: string;
  /** "3 days", shown next to the dates once both are valid. */
  lengthLabel: string | null;
  /** Already-booked periods, so borrowers can pick free dates. */
  booked: string[] | undefined;
  messageMax: number;
  errors: Partial<Record<Field, string>>;
  formError: string | null;
  submitting: boolean;
  setStart: (value: string) => void;
  setEnd: (value: string) => void;
  setMessage: (value: string) => void;
  submit: (event: FormEvent) => Promise<void>;
}

export function useRequestLoanVM(props: {
  toolId: Id<"tools">;
  toolName: string;
  onSent: (message: string) => void;
}): RequestLoanVM {
  const today = useToday();
  const request = useMutation(api.presentation.loans.request);
  const booked = useQuery(api.presentation.loans.bookedDates, { toolId: props.toolId, today });

  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(addDays(today, 2));
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const days = startDate && endDate ? daysBetween(startDate, endDate) + 1 : 0;

  return {
    toolName: props.toolName,
    startDate,
    endDate,
    message,
    minStart: today,
    maxEnd: addDays(startDate || today, MAX_LOAN_DAYS - 1),
    lengthLabel: days >= 1 && days <= MAX_LOAN_DAYS ? `${days} ${days === 1 ? "day" : "days"}` : null,
    booked: booked?.map((r) => formatRange(r.start, r.end, today)),
    messageMax: LOAN_MESSAGE_MAX,
    errors,
    formError,
    submitting,

    setStart: (value) => {
      setStartDate(value);
      // Keep the range valid as the start moves: same length if possible.
      if (value && endDate && value > endDate) setEndDate(value);
      setErrors((e) => ({ ...e, startDate: undefined, endDate: undefined }));
    },
    setEnd: (value) => {
      setEndDate(value);
      setErrors((e) => ({ ...e, endDate: undefined }));
    },
    setMessage: (value) => {
      setMessage(value);
      setErrors((e) => ({ ...e, message: undefined }));
    },

    submit: async (event) => {
      event.preventDefault();
      setFormError(null);
      setSubmitting(true);
      try {
        await request({ toolId: props.toolId, startDate, endDate, message: message.trim() || undefined });
        props.onSent(`Request sent. We'll let you know when the owner answers. It's in My requests.`);
      } catch (error) {
        const { message: text, field } = toUserError(error);
        if (field === "startDate" || field === "endDate" || field === "message") setErrors({ [field]: text });
        else setFormError(text);
      } finally {
        setSubmitting(false);
      }
    },
  };
}
