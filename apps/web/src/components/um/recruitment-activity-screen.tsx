import type { ReactNode } from "react";
import type { RecruitmentTab } from "@/home/activities.server";
import { monthOf } from "@/lib/manila-month";
import { RecruitmentFunnelSection } from "./recruitment-funnel";

export interface RecruitmentActivityScreenProps {
	recruitment: RecruitmentTab;
	/** the recruitment funnel read over another manila month, yyyy-mm */
	onRecruitMonth: (month: string) => void;
	/** the agent filter, drawn in the funnel's header row beside the month control */
	filter?: ReactNode;
	className?: string;
}

/** the Recruitment page: the recruitment funnel over its own month */
export function RecruitmentActivityScreen({
	recruitment: { date, recruitment },
	onRecruitMonth,
	filter,
	className,
}: RecruitmentActivityScreenProps) {
	return (
		<RecruitmentFunnelSection
			className={className}
			currentMonth={monthOf(date)}
			filter={filter}
			groups={recruitment.groups}
			month={recruitment.month}
			onMonth={onRecruitMonth}
		/>
	);
}
