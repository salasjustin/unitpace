import { expect, it } from "vitest";
import { type LoggedField, rankOnLogged } from "./logged-rank";

const runner = (name: string, logged: number): LoggedField<null> => ({
	agentCode: name,
	name,
	counts: null,
	logged,
});

it("ranks on activities logged, crowning three and sharing a tie", () => {
	const rows = rankOnLogged([
		runner("PERALTA, KATRINA", 1),
		runner("SANDOVAL, ALEX", 6),
		runner("ZAMORA, LEO", 0),
		runner("TAN, MIA", 10),
		runner("BACANI, ENRICO", 6),
	]);

	expect(
		rows.map(({ name, place, crown, tied, rankValue }) => ({
			name,
			place,
			crown,
			tied,
			rankValue,
		})),
	).toEqual([
		{ name: "TAN, MIA", place: 1, crown: 1, tied: false, rankValue: 10 },
		{ name: "BACANI, ENRICO", place: 2, crown: 2, tied: true, rankValue: 6 },
		{ name: "SANDOVAL, ALEX", place: 2, crown: 2, tied: true, rankValue: 6 },
		{
			name: "PERALTA, KATRINA",
			place: 4,
			crown: null,
			tied: false,
			rankValue: 1,
		},
		// logged nothing: a row, never a crown
		{ name: "ZAMORA, LEO", place: 5, crown: null, tied: false, rankValue: 0 },
	]);
});
