import { expect, it } from "vitest";
import { CAREER_PREVIEW_ITEM } from "@/recruit/career-preview";
import { CAREER_PREVIEW_ITEM_ID } from "./career-preview-item";

it("names the item the server treats as the career preview", () => {
	expect(CAREER_PREVIEW_ITEM_ID).toBe(CAREER_PREVIEW_ITEM);
});
