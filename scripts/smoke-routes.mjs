import pg from "pg";

if (!process.env.DATABASE_URL) {
	console.error("DATABASE_URL is not set. Check your .env file.");
	process.exit(1);
}

const base = (process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(
	/\/$/,
	"",
);
const email = "smoke-test@chekkpoint.local";
const password = "Smoke-test-password-1";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const one = async (sql, params = []) =>
	(await client.query(sql, params)).rows[0] ?? {};

let cookie = "";
const remember = (res) => {
	for (const c of res.headers.getSetCookie()) {
		const pair = c.split(";")[0];
		const name = pair.split("=")[0];
		cookie = [
			...cookie.split("; ").filter((p) => p && !p.startsWith(`${name}=`)),
			pair,
		].join("; ");
	}
};
const authPost = async (path, body) => {
	const res = await fetch(`${base}/api/auth/${path}`, {
		method: "POST",
		headers: { "content-type": "application/json", origin: base, cookie },
		body: JSON.stringify(body),
	});
	remember(res);
	return res;
};

await authPost("sign-up/email", { email, password, name: "Smoke Test" });
await client.query("update users set email_verified = true where email = $1", [
	email,
]);
await client.query(
	`insert into organization_members (organization_id, user_id, role)
	 select o.id, u.id, 'owner' from organizations o, users u where u.email = $1
	 on conflict do nothing`,
	[email],
);
const signIn = await authPost("sign-in/email", { email, password });
if (!signIn.ok) {
	console.error(`Sign-in failed: ${signIn.status} ${await signIn.text()}`);
	process.exit(1);
}

const group = await one(
	`select g.id, g.slug, o.slug as org from event_groups g
	 join organizations o on o.id = g.organization_id
	 where exists (select 1 from events e join entrants n on n.event_id = e.id where e.event_group_id = g.id)
	 order by g.start_date limit 1`,
);
const event = await one(
	"select id from events where event_group_id = $1 order by name limit 1",
	[group.id],
);
const entrant = await one(
	"select id from entrants where event_id = $1 limit 1",
	[event.id],
);
const course = await one(
	"select c.id from courses c join organizations o on o.id = c.organization_id where o.slug = $1 limit 1",
	[group.org],
);
const timingPoint = await one(
	`select t.id from timing_points t join course_splits s on s.timing_point_id = t.id
	 join events e on e.course_id = s.course_id where e.id = $1 limit 1`,
	[event.id],
);
const person = await one("select id from people limit 1");

const hub = `/orgs/${group.org}/event-groups/${group.slug}`;
const sub = `${hub}/events/${event.id}`;
const routes = [
	"/",
	"/events",
	`/events/${group.slug}`,
	`/events/${group.slug}/entrants`,
	`/events/${group.slug}/entrants/${entrant.id}`,
	`/events/${group.slug}/results`,
	`/events/${group.slug}/course`,
	`/events/${group.slug}/crew`,
	`/courses/${course.id}`,
	"/athletes",
	`/athletes/${person.id}`,
	`/organizers/${group.org}`,
	"/about",
	"/for-athletes",
	"/for-organizers",
	"/for-volunteers",
	"/sign-in",
	"/sign-up",
	"/forgot-password",
	"/account",
	"/orgs",
	"/orgs/new",
	`/orgs/${group.org}`,
	`/orgs/${group.org}/courses`,
	`/orgs/${group.org}/courses/${course.id}`,
	`/orgs/${group.org}/timing-points`,
	`/orgs/${group.org}/event-groups`,
	`/orgs/${group.org}/events`,
	`/orgs/${group.org}/members`,
	`/orgs/${group.org}/settings`,
	hub,
	`${hub}/rules-staff`,
	`${hub}/stations`,
	`${hub}/stations/${timingPoint.id}`,
	`${hub}/sar`,
	`${hub}/raw-stream`,
	`${hub}/logger`,
	sub,
	`${sub}/course`,
	`${sub}/entrants`,
	`${sub}/sar`,
	`${sub}/audit`,
];

let failures = 0;
for (const route of routes) {
	const res = await fetch(base + route, {
		headers: { cookie },
		redirect: "manual",
	});
	const body = await res.text();
	const ssrError = body.match(/new Error\("([^"]{0,200})/)?.[1];
	const ok = res.status < 400 && !ssrError;
	if (!ok) failures++;
	const detail = ssrError ?? res.headers.get("location") ?? "";
	console.log(`${ok ? "ok  " : "FAIL"} ${res.status} ${route} ${detail}`);
}

const adminRoutes = ["/manage-db", "/hello", "/redis"];
const statusOf = async (route) =>
	(await fetch(base + route, { headers: { cookie }, redirect: "manual" }))
		.status;
const check = (ok, label) => {
	if (!ok) failures++;
	console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
};

for (const route of adminRoutes) {
	const status = await statusOf(route);
	check(status === 404, `${status} ${route} hidden from non-admins`);
}
const anonShape = await fetch(`${base}/api/shapes/hello-world?offset=-1`);
check(
	anonShape.status === 403,
	`${anonShape.status} shape proxy refuses anonymous`,
);

await client.query("update users set role = 'admin' where email = $1", [email]);
try {
	for (const route of adminRoutes) {
		const status = await statusOf(route);
		check(status === 200, `${status} ${route} open to admins`);
	}
} finally {
	await client.query("update users set role = 'user' where email = $1", [
		email,
	]);
	await client.end();
}

const total = routes.length + adminRoutes.length * 2 + 1;
console.log(
	failures === 0
		? `\nAll ${total} checks passed.`
		: `\n${failures} of ${total} checks failed.`,
);
process.exit(failures === 0 ? 0 : 1);
