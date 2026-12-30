// creates the deployment's um seat through POST /api/setup/first-um and prints the claim link.
// usage: SETUP_TOKEN=… pnpm first-um <origin> "<name>" <email> <agent code>
const [origin, name, email, agentCode] = process.argv.slice(2);
const token = process.env.SETUP_TOKEN;

if (!origin || !name || !email || !agentCode || !token) {
	console.error(
		'usage: SETUP_TOKEN=… pnpm first-um <origin> "<name>" <email> <agent code>',
	);
	process.exit(2);
}

const res = await fetch(new URL("/api/setup/first-um", origin), {
	method: "POST",
	headers: {
		authorization: `Bearer ${token}`,
		"content-type": "application/json",
	},
	body: JSON.stringify({ name, email, agentCode }),
});
const body = await res.text();

if (res.status !== 201) {
	const hint = {
		401: "SETUP_TOKEN doesn't match the deployment's secret",
		404: "the deployment has no SETUP_TOKEN secret",
		409: "not created",
	}[res.status];
	console.error(`${res.status}${hint ? ` (${hint})` : ""}: ${body}`);
	process.exit(1);
}

const { claimLink, emailed } = JSON.parse(body);
console.log(
	emailed
		? `invite emailed to ${email}`
		: "invite email failed; send this link by hand",
);
console.log(claimLink);
