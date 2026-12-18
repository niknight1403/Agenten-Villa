import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { ENV } from "./env";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

const LEGACY_LOCAL_OWNER = "local:owner";

function accountMatches(email: string | null, configured: string | undefined) {
  const match = configured?.trim().toLowerCase();
  return Boolean(match && email?.trim().toLowerCase() === match);
}

/** Use only a verified login or a deliberately configured authenticated owner.
 * Stored admin rows from older versions are not evidence of authorization.
 */
function authorizedUser(user: User): User | null {
  if (user.openId === LEGACY_LOCAL_OWNER) return null;
  const verifiedGoogle =
    user.openId.startsWith("google:") && user.loginMethod === "google-verified";
  const authenticatedOwner = Boolean(ENV.ownerOpenId && user.openId === ENV.ownerOpenId);
  const adminEmail = accountMatches(user.email, process.env.AGENT_ADMIN_EMAIL);
  const operatorEmail = accountMatches(user.email, process.env.AGENT_OPERATOR_EMAIL);
  return {
    ...user,
    role: authenticatedOwner || (verifiedGoogle && adminEmail)
      ? "admin"
      : user.role === "admin" ? "user" : user.role,
    email: !verifiedGoogle && !authenticatedOwner && (adminEmail || operatorEmail)
      ? null
      : user.email,
  };
}

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;
  try {
    user = authorizedUser(await sdk.authenticateRequest(opts.req));
  } catch {
    // Public procedures may use an anonymous context. Protected routes cannot.
  }
  return { req: opts.req, res: opts.res, user };
}
