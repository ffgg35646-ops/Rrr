import { NextResponse } from "next/server";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/mongodb";
import { createSession, makePasswordHash, newPasswordSalt } from "@/lib/auth";

export const runtime = "nodejs";

function redirectError(request: Request, code: string) {
  return NextResponse.redirect(new URL("/?google_error=" + encodeURIComponent(code), request.url));
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const cookieState = request.headers.get("cookie")?.split(";").map(value => value.trim())
    .find(value => value.startsWith("rrr_google_oauth_state="))?.slice("rrr_google_oauth_state=".length) || "";
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) return redirectError(request, "missing_config");
  if (!code || !state || !cookieState || state.length !== cookieState.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(cookieState))) return redirectError(request, "invalid_state");

  try {
    const callback = new URL("/api/auth/google/callback", request.url).toString();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: callback, grant_type: "authorization_code" })
    });
    const tokenData = await tokenResponse.json() as { access_token?: string };
    if (!tokenResponse.ok || !tokenData.access_token) return redirectError(request, "token_exchange_failed");
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: "Bearer " + tokenData.access_token }
    });
    const profile = await profileResponse.json() as { sub?: string; email?: string; email_verified?: boolean; name?: string; picture?: string };
    const email = String(profile.email || "").trim().toLowerCase();
    if (!profileResponse.ok || !profile.sub || !email || profile.email_verified !== true) return redirectError(request, "unverified_email");

    const db = await getDb();
    const users = db.collection("users");
    await users.createIndex({ email: 1 }, { unique: true, sparse: true });
    await users.createIndex({ username: 1 }, { unique: true });
    let user = await users.findOne({ email });
    if (user?.active === false) return redirectError(request, "account_disabled");
    if (!user) {
      const baseUsername = (email.split("@")[0] || "user").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 30) || "user";
      let username = baseUsername;
      for (let suffix = 1; await users.findOne({ username }); suffix += 1) username = baseUsername.slice(0, 34) + suffix;
      const salt = newPasswordSalt();
      const passwordHash = await makePasswordHash(randomBytes(48).toString("hex"), salt);
      const created = {
        fullName: String(profile.name || username).slice(0, 120), username, email,
        phone: "", salt, passwordHash, accountId: randomUUID(), storeId: randomUUID(),
        role: "owner", emailVerified: true, googleSub: profile.sub,
        googlePicture: String(profile.picture || ""), createdAt: new Date()
      };
      const result = await users.insertOne(created);
      user = { ...created, _id: result.insertedId };
    } else {
      await users.updateOne({ _id: user._id }, { $set: { emailVerified: true, googleSub: profile.sub, googlePicture: String(profile.picture || user.googlePicture || "") } });
      user = { ...user, emailVerified: true, googleSub: profile.sub };
    }
    if (!user.accountId || !user.storeId) {
      const accountId = String(user.accountId || randomUUID());
      const storeId = String(user.storeId || randomUUID());
      await users.updateOne({ _id: user._id }, { $set: { accountId, storeId, legacyOwner: true } });
      user = { ...user, accountId, storeId, legacyOwner: true };
    }
    const id = String(user._id);
    const token = createSession({ id, username: user.username, accountId: user.accountId, storeId: user.storeId, legacyOwner: user.legacyOwner });
    const session = {
      token,
      user: {
        id, username: user.username, fullName: user.fullName, phone: user.phone, email: user.email,
        role: user.role || "owner", accountId: user.accountId, storeId: user.storeId,
        branchId: user.branchId, businessDomainKey: String(user.businessDomainKey || ""),
        businessDomainName: String(user.businessDomainName || ""),
        pages: user.pages && typeof user.pages === "object" ? user.pages : undefined
      },
      offlineCredential: user.salt && user.passwordHash ? { salt: user.salt, hash: user.passwordHash } : undefined
    };
    const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
    return NextResponse.redirect(new URL("/#google_session=" + payload, request.url));
  } catch (error) {
    console.error("[auth/google] OAuth callback failed", error);
    return redirectError(request, "callback_failed");
  }
}
