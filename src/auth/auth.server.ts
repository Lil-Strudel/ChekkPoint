import "@tanstack/solid-start/server-only";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { admin } from "better-auth/plugins/admin";
import { emailOTP } from "better-auth/plugins/email-otp";
import {
	type GenericOAuthConfig,
	genericOAuth,
} from "better-auth/plugins/generic-oauth";
import { magicLink } from "better-auth/plugins/magic-link";
import { organization } from "better-auth/plugins/organization";
import { tanstackStartCookies } from "better-auth/tanstack-start/solid";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { db } from "../db";
import {
	accounts,
	courses,
	eventGroups,
	organizationInvitations,
	organizationMembers,
	organizations,
	passkeys,
	sessions,
	users,
	verifications,
} from "../db/schema";
import { env } from "../env";
import { organizationInput } from "../orgs/orgs.shared";
import { ac, roles } from "./access";
import { sendEmail } from "./email.server";
import { ensurePersonForUser } from "./people.server";
import { redisRateLimitStorage } from "./rate-limit.server";

const DAY = 60 * 60 * 24;

// The client validates too, but the organization endpoints are public API.
function assertValidOrganization(organization: {
	name?: string;
	slug?: string;
}) {
	const result = organizationInput
		.partial()
		.safeParse({ name: organization.name, slug: organization.slug });
	if (!result.success) {
		throw new APIError("BAD_REQUEST", {
			message: result.error.issues[0].message,
		});
	}
}

const stravaAthlete = z.object({
	id: z.number(),
	firstname: z.string().nullish(),
	lastname: z.string().nullish(),
	profile: z.httpUrl().nullish(),
});

// Strava never shares an email, so it can only be linked to an existing user, not used to sign in.
const strava: GenericOAuthConfig[] =
	env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET
		? [
				{
					providerId: "strava",
					name: "Strava",
					clientId: env.STRAVA_CLIENT_ID,
					clientSecret: env.STRAVA_CLIENT_SECRET,
					authorizationUrl: "https://www.strava.com/oauth/authorize",
					tokenUrl: "https://www.strava.com/oauth/token",
					scopes: ["read"],
					pkce: false,
					disableSignUp: true,
					async getUserInfo(tokens) {
						const res = await fetch("https://www.strava.com/api/v3/athlete", {
							headers: { Authorization: `Bearer ${tokens.accessToken}` },
						});
						if (!res.ok) return null;
						const parsed = stravaAthlete.safeParse(await res.json());
						if (!parsed.success) return null;
						const athlete = parsed.data;
						return {
							id: String(athlete.id),
							name: [athlete.firstname, athlete.lastname]
								.filter(Boolean)
								.join(" "),
							image: athlete.profile ?? undefined,
							emailVerified: false,
						};
					},
				},
			]
		: [];

export const auth = betterAuth({
	appName: "ChekkPoint",
	baseURL: env.BETTER_AUTH_URL,
	secret: env.BETTER_AUTH_SECRET,
	database: drizzleAdapter(db, {
		provider: "pg",
		schema: {
			user: users,
			session: sessions,
			account: accounts,
			verification: verifications,
			passkey: passkeys,
			organization: organizations,
			member: organizationMembers,
			invitation: organizationInvitations,
		},
	}),
	advanced: {
		database: { generateId: "uuid" },
		ipAddress: { ipAddressHeaders: ["x-real-ip"] },
	},
	rateLimit: {
		enabled: true,
		customStorage: redisRateLimitStorage,
		customRules: {
			"/sign-in/email": { window: 60, max: 5 },
			"/sign-up/email": { window: 60, max: 5 },
			"/request-password-reset": { window: 300, max: 3 },
			"/email-otp/send-verification-otp": { window: 300, max: 3 },
			"/sign-in/email-otp": { window: 60, max: 5 },
			"/sign-in/magic-link": { window: 300, max: 3 },
			"/send-verification-email": { window: 300, max: 3 },
		},
	},
	verification: { storeIdentifier: "hashed" },
	session: { expiresIn: 30 * DAY, updateAge: DAY, freshAge: DAY },
	emailAndPassword: {
		enabled: true,
		requireEmailVerification: true,
		revokeSessionsOnPasswordReset: true,
		async sendResetPassword({ user, url }) {
			sendEmail({
				to: user.email,
				subject: "Reset your ChekkPoint password",
				text: `Reset your password: ${url}`,
			});
		},
	},
	emailVerification: {
		sendOnSignUp: true,
		sendOnSignIn: true,
		autoSignInAfterVerification: true,
		async sendVerificationEmail({ user, url }) {
			sendEmail({
				to: user.email,
				subject: "Verify your ChekkPoint email",
				text: `Verify your email: ${url}`,
			});
		},
	},
	socialProviders:
		env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
			? {
					google: {
						clientId: env.GOOGLE_CLIENT_ID,
						clientSecret: env.GOOGLE_CLIENT_SECRET,
					},
				}
			: {},
	account: {
		encryptOAuthTokens: true,
		accountLinking: {
			trustedProviders: ["google", "strava"],
			allowDifferentEmails: true,
		},
	},
	databaseHooks: {
		user: {
			create: {
				// Email-code and magic-link sign-ups arrive without a name.
				async before(user) {
					if (user.name.trim()) return;
					return { data: { ...user, name: user.email.split("@")[0] } };
				},
				async after(user) {
					if (user.emailVerified) await ensurePersonForUser(user);
				},
			},
			update: {
				async after(user) {
					if (user.emailVerified) await ensurePersonForUser(user);
				},
			},
		},
	},
	plugins: [
		emailOTP({
			storeOTP: "hashed",
			async sendVerificationOTP({ email, otp, type }) {
				sendEmail({
					to: email,
					subject: `Your ChekkPoint code: ${otp}`,
					text: `Your ${type} code is ${otp}. It expires in 5 minutes.`,
				});
			},
		}),
		magicLink({
			async sendMagicLink({ email, url }) {
				sendEmail({
					to: email,
					subject: "Sign in to ChekkPoint",
					text: `Sign in: ${url}`,
				});
			},
		}),
		passkey({
			rpID: new URL(env.BETTER_AUTH_URL).hostname,
			rpName: "ChekkPoint",
			origin: new URL(env.BETTER_AUTH_URL).origin,
		}),
		genericOAuth({ config: strava }),
		organization({
			ac,
			roles,
			allowUserToCreateOrganization: true,
			organizationLimit: 10,
			organizationHooks: {
				async beforeCreateOrganization({ organization }) {
					assertValidOrganization(organization);
				},
				async beforeUpdateOrganization({ organization }) {
					assertValidOrganization(organization);
				},
				// Restrict foreign keys (events -> courses, splits -> timing points)
				// fail midway through the organization's cascade, so clear the
				// dependent rows in an order that satisfies them first.
				async beforeDeleteOrganization({ organization }) {
					await db.transaction(async (tx) => {
						await tx
							.delete(eventGroups)
							.where(eq(eventGroups.organizationId, organization.id));
						await tx
							.delete(courses)
							.where(eq(courses.organizationId, organization.id));
					});
				},
			},
			async sendInvitationEmail({ id, email, organization, inviter, role }) {
				sendEmail({
					to: email,
					subject: `Join ${organization.name} on ChekkPoint`,
					text: `${inviter.user.name} invited you to ${organization.name} as ${role}.\nAccept: ${env.BETTER_AUTH_URL}/accept-invitation/${id}`,
				});
			},
		}),
		admin(),
		tanstackStartCookies(),
	],
});

export type AuthSession = typeof auth.$Infer.Session;
