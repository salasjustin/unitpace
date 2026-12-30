import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { umRequired } from "@/auth/seat-required";
import { getDb } from "@/db/get-db.server";
import { manilaDate } from "@/lib/manila-day";
import { moveAgent, readAgentDetail } from "./agent-detail.server";
import {
	agentRef,
	inactiveChangeInput,
	reportsToChangeInput,
} from "./agent-detail-inputs";
import { setInactive } from "./inactive.server";

/** one agent's detail screen: a seat, a roster code no seat carries, or null for neither */
export const getAgentDetail = createServerFn({ method: "GET" })
	.middleware([umRequired])
	.validator(agentRef)
	.handler(({ data }) => {
		setResponseHeader("Cache-Control", "no-store");
		return readAgentDetail(getDb(), data.agentCode, manilaDate());
	});

/** *Mark inactive* and *Mark active*: the tag that takes an agent off the active team and back */
export const setAgentInactive = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(inactiveChangeInput)
	.handler(({ data }) => setInactive(getDb(), data, manilaDate()));

/** the *Reports to* control */
export const setReportsTo = createServerFn({ method: "POST" })
	.middleware([umRequired])
	.validator(reportsToChangeInput)
	.handler(({ data }) => moveAgent(getDb(), data));
