import type { SalesStep } from "@/home/sales-funnel";

/**
 * the five steps as the unit says them. the counters' label map cannot serve: presented and issued
 * are no counters at all, and the counter behind a presentation is named for the appointment
 */
export const SALES_STEP_LABEL: Record<SalesStep, string> = {
	approached: "Approached",
	presented: "Presented",
	closed: "Closed",
	submitted: "Submitted",
	issued: "Issued",
};
