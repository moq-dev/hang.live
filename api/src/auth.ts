import { createMiddleware } from "hono/factory";
import * as JWT from "jose";
import { z } from "zod";
import type * as Account from "./account";
import { accountIdSchema, guestSchema, oauthChallenge } from "./client";
import type RootContext from "./context";

// Use ZOD to validate the payload
const tokenSchema = z.object({
	sub: accountIdSchema,
	exp: z.number(),
	iat: z.number(),
});

// The claims of a verified session token.
export type Token = z.infer<typeof tokenSchema>;

const codeSchema = z.object({
	sub: accountIdSchema,
	challenge: z.string(),
});

// Login codes carry this header type so they can never pass as a session token, or vice versa.
const CODE_TYPE = "hang-oauth-code";

// How long a session token stays valid.
const SESSION_LIFETIME = 365 * 24 * 60 * 60;

// Guest credentials carry this header type so they can never pass as a session token or login code.
const GUEST_TYPE = "hang-guest";

// Long enough to load the app from a deep link, short enough that a leaked code soon expires.
const CODE_LIFETIME = 5 * 60;

// Signs and verifies session tokens, login codes, and guest credentials with the API's secret.
export class Context {
	#secretKey: Uint8Array;

	constructor(env: { AUTH_SECRET: string }) {
		this.#secretKey = new TextEncoder().encode(env.AUTH_SECRET);
	}

	async create(userId: string): Promise<string> {
		const now = Math.floor(Date.now() / 1000);

		return await new JWT.SignJWT({
			sub: userId,
			iat: now,
			exp: now + SESSION_LIFETIME,
		})
			.setProtectedHeader({ alg: "HS256" })
			.sign(this.#secretKey);
	}

	// Returns the session, or undefined for a token that is malformed, expired, forged, or not a session.
	async verify(token: string): Promise<Token | undefined> {
		let verified: JWT.JWTVerifyResult;
		try {
			verified = await JWT.jwtVerify(token, this.#secretKey, { algorithms: ["HS256"] });
		} catch {
			return;
		}

		if (verified.protectedHeader.typ !== undefined) return;

		const parsed = tokenSchema.safeParse(verified.payload);
		if (!parsed.success) {
			console.warn("failed to verify token", parsed.error);
			return;
		}

		return parsed.data;
	}

	// Issue a fresh guest identity and the credential that proves it on every later join.
	// It never expires: the identity is a random path that only outlives the browser storage holding it.
	async createGuest(): Promise<{ path: string; credential: string }> {
		const path = `guest/${crypto.randomUUID()}`;
		const credential = await new JWT.SignJWT({})
			.setProtectedHeader({ alg: "HS256", typ: GUEST_TYPE })
			.setSubject(path)
			.setIssuedAt()
			.sign(this.#secretKey);
		return { path, credential };
	}

	// Returns the guest path a credential proves, or undefined for one this API did not issue.
	async verifyGuest(credential: string): Promise<string | undefined> {
		let payload: JWT.JWTPayload;
		try {
			({ payload } = await JWT.jwtVerify(credential, this.#secretKey, {
				algorithms: ["HS256"],
				typ: GUEST_TYPE,
			}));
		} catch {
			return;
		}

		const parsed = guestSchema.safeParse(payload.sub);
		return parsed.success ? parsed.data : undefined;
	}

	// Mint a short-lived login code that only the holder of the challenge's verifier can redeem.
	async createCode(account: Account.Id, challenge: string): Promise<string> {
		return await new JWT.SignJWT({ challenge })
			.setProtectedHeader({ alg: "HS256", typ: CODE_TYPE })
			.setSubject(account)
			.setIssuedAt()
			.setExpirationTime(`${CODE_LIFETIME}s`)
			.sign(this.#secretKey);
	}

	// Exchange a login code and its verifier for a session token, or undefined if either is wrong.
	async redeemCode(code: string, verifier: string): Promise<string | undefined> {
		let payload: JWT.JWTPayload;
		try {
			({ payload } = await JWT.jwtVerify(code, this.#secretKey, { algorithms: ["HS256"], typ: CODE_TYPE }));
		} catch {
			return;
		}

		const parsed = codeSchema.safeParse(payload);
		if (!parsed.success) return;
		if ((await oauthChallenge(verifier)) !== parsed.data.challenge) return;

		return await this.create(parsed.data.sub);
	}
}

// Rejects a request without a valid session token for an existing account, and sets `account_id` from one.
export const required = createMiddleware<{
	Bindings: Env;
	Variables: {
		account_id: Account.Id;
		ctx: RootContext;
	};
}>(async (c, next) => {
	const token = c.req.header("Authorization")?.replace(/^Bearer\s+/, "");
	if (!token) return c.text("Unauthorized", 401);

	const user = await c.var.ctx.auth.verify(token);
	if (!user) return c.text("Unauthorized", 401);
	// Session tokens outlive a deleted account, so each use checks the account still exists.
	if (!(await c.var.ctx.account.exists(user.sub))) return c.text("Unauthorized", 401);

	c.set("account_id", user.sub);
	return await next();
});

// Sets `account_id` when the request carries a valid session token, and lets a request without one through as a guest.
// A token for a deleted account is unauthorized.
export const optional = createMiddleware<{
	Bindings: Env;
	Variables: {
		account_id?: Account.Id;
		ctx: RootContext;
	};
}>(async (c, next) => {
	const token = c.req.header("Authorization")?.replace(/^Bearer\s+/, "");
	if (!token) return await next();

	const user = await c.var.ctx.auth.verify(token);
	if (!user) return await next();
	// Unlike a bad token, a deleted account's is refused, so the client drops it before rejoining as a guest.
	if (!(await c.var.ctx.account.exists(user.sub))) return c.text("Unauthorized", 401);

	c.set("account_id", user.sub);
	return await next();
});
