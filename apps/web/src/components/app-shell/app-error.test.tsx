// @vitest-environment jsdom
import "@/testing/dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, type AppErrorProps } from "./app-error";
import { AppShell, type AppShellProps, type RenderLink } from "./app-shell";

const renderLink: RenderLink = ({ to, exact, children, ...props }) => (
	<a href={to} data-exact={exact} {...props}>
		{children}
	</a>
);

function mount(overrides: Partial<AppErrorProps> = {}) {
	const props: AppErrorProps = {
		homePath: "/agent",
		onRetry: vi.fn(async () => {}),
		renderLink,
		...overrides,
	};
	render(<AppError {...props} />);
	return props;
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("AppError", () => {
	it("says what happened in plain words, with a way back in", () => {
		mount();
		expect(
			screen.getByRole("heading", { name: "This page didn't load" }),
		).toBeVisible();
		expect(screen.getByText("The connection may have dropped.")).toBeVisible();
		expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
		expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute(
			"href",
			"/agent",
		);
	});

	it("retries on the primary press", async () => {
		const user = userEvent.setup();
		const { onRetry } = mount();
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(onRetry).toHaveBeenCalledTimes(1);
	});

	it("holds the press while the retry is in flight, without dropping focus", async () => {
		const user = userEvent.setup();
		let finish = () => {};
		const onRetry = vi.fn(
			() => new Promise<void>((resolve) => (finish = resolve)),
		);
		mount({ onRetry });
		await user.click(screen.getByRole("button", { name: "Try again" }));
		const pending = await screen.findByRole("button", { name: "Trying…" });
		expect(pending).toHaveAttribute("aria-disabled", "true");
		expect(pending).toHaveFocus();
		await user.click(pending);
		expect(onRetry).toHaveBeenCalledTimes(1);
		finish();
		expect(
			await screen.findByRole("button", { name: "Try again" }),
		).not.toHaveAttribute("aria-disabled", "true");
	});

	it("settles the press when the retry fails too, so it can be pressed again", async () => {
		const user = userEvent.setup();
		const onRetry = vi.fn(() => Promise.reject(new Error("still offline")));
		mount({ onRetry });
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(
			await screen.findByRole("button", { name: "Try again" }),
		).not.toHaveAttribute("aria-disabled", "true");
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(onRetry).toHaveBeenCalledTimes(2);
	});

	it("reaches the retry before the way home by keyboard", async () => {
		const user = userEvent.setup();
		mount();
		await user.tab();
		expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus();
		await user.tab();
		expect(screen.getByRole("link", { name: "Go home" })).toHaveFocus();
	});

	it("logs the error it is given and renders none of it", () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const error = new Error("D1_ERROR: Network connection lost.");
		const { container } = render(
			<AppError
				error={error}
				homePath="/"
				onRetry={vi.fn()}
				renderLink={renderLink}
			/>,
		);
		expect(container.textContent).not.toContain("D1_ERROR");
		expect(container.textContent).not.toContain("Network connection lost");
		expect(logged).toHaveBeenCalledWith(expect.any(String), error);
	});
});

describe("AppError in the shell", () => {
	const shellProps = {
		view: "agent",
		role: "agent",
		currentPath: "/agent",
		unitName: "Bacolod North Unit of the Negros Occidental Agency Office",
		unitMarkSrc: "/icon-192.png",
		user: { displayName: "Divina Grace Espino" },
		onSignOut: () => {},
		renderLink,
	} satisfies Omit<AppShellProps, "children">;

	it("sits inside the shell it failed in: the nav and the unit are still there", () => {
		render(
			<AppShell {...shellProps}>
				<AppError homePath="/agent" onRetry={vi.fn()} renderLink={renderLink} />
			</AppShell>,
		);
		expect(
			screen.getByRole("heading", { name: "This page didn't load" }),
		).toBeVisible();
		expect(
			screen.getAllByRole("navigation", { name: "Main" }),
		).not.toHaveLength(0);
		expect(
			screen.getByRole("img", { name: shellProps.unitName }),
		).toBeVisible();
	});
});
