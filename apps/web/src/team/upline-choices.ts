import { everyMember, isActive, type TeamMember } from "./members";

interface UplineChoice {
	agentCode: string;
	name: string;
}

/** the picker's first choice: an empty code is the top of the unit, where the um is */
const TOP_OF_UNIT: UplineChoice = { agentCode: "", name: "Top of the unit" };

/** everyone in force a seat can hang under, for the *Reports to* pickers */
export const uplineChoices = (rows: TeamMember[]): UplineChoice[] => [
	TOP_OF_UNIT,
	...everyMember(rows)
		.filter(isActive)
		.map((member) => ({ agentCode: member.agentCode, name: member.name })),
];
