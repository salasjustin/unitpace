import { defaultParseSearch } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { emailSignInSearch, signInSearch } from "./-search";

const parse = (search: string) =>
	emailSignInSearch.parse(defaultParseSearch(search));

describe("emailSignInSearch", () => {
	it("keeps an all-digit code a string", () => {
		expect(parse("?email=a%40b.com&code=408199")).toEqual({
			email: "a@b.com",
			code: "408199",
		});
	});

	it("keeps a leading-zero code as sent", () => {
		expect(parse("?email=a%40b.com&code=012345").code).toBe("012345");
	});

	it("leaves both out when the link carries neither", () => {
		expect(parse("?")).toEqual({});
	});
});

describe("signInSearch", () => {
	const parseSignIn = (search: string) =>
		signInSearch.parse(defaultParseSearch(search));

	it("carries the code an oauth refusal named", () => {
		expect(parseSignIn("?error=access_denied")).toEqual({
			error: "access_denied",
		});
	});

	it("keeps an all-digit code a string rather than turning the door away", () => {
		expect(parseSignIn("?error=1").error).toBe("1");
	});

	it("leaves the code out when the visitor came to sign in herself", () => {
		expect(parseSignIn("?")).toEqual({});
	});
});
