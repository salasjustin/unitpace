import { screen } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

type User = ReturnType<typeof userEvent.setup>;

const findDay = (date: string) =>
	document.querySelector<HTMLButtonElement>(`[data-day="${date}"] button`);

/** one yyyy-mm-dd day's press on the calendar showing it */
export function dayButton(date: string): HTMLButtonElement {
	const press = findDay(date);
	if (!press) throw new Error(`expected ${date} on the calendar`);
	return press;
}

/** presses one yyyy-mm-dd day on the open calendar, paging months to reach it */
export async function pressDay(user: User, date: string) {
	for (let page = 0; page < 60; page++) {
		const press = findDay(date);
		if (press) return user.click(press);
		const shown = document.querySelector("[data-day]:not([data-outside])");
		const month = shown?.getAttribute("data-day")?.slice(0, 7);
		if (!month) throw new Error("expected a calendar on screen");
		await user.click(
			screen.getByRole("button", {
				name:
					date.slice(0, 7) < month
						? "Go to the Previous Month"
						: "Go to the Next Month",
			}),
		);
	}
	throw new Error(`no day ${date} within five years of the calendar`);
}

/** presses two days on the open calendar, in the order given */
export async function pickRange(user: User, first: string, second: string) {
	await pressDay(user, first);
	await pressDay(user, second);
}
