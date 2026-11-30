import {
    SupabaseRequestError,
    supabaseAuth,
    supabaseRequest,
    findProfileByUsername,
    upsertAuthProfile,
    getProfileById,
    deleteAuthUser
} from "../config/supabase.js";

export const AUTH_COOKIE_ACCESS = "studyflow_access";
export const AUTH_COOKIE_REFRESH = "studyflow_refresh";
export const AUTH_COOKIE_PERSIST = "studyflow_persist";
export const AUTH_SESSION_DAYS = 14;
export const CORE_SERVICE_CONSENT_VERSION = "2026-11-19-v1";

function cookieBase(req) {
    const configuredOrigin = process.env.APP_ORIGIN || "http://localhost:3000";
    return {
        httpOnly: true,
        sameSite: "lax",
        secure: Boolean(req.secure) || new URL(configuredOrigin).protocol === "https:",
        path: "/"
    };
}

export function setSupabaseSessionCookies(res, req, session, persistent = true) {
    if (!session?.access_token || !session?.refresh_token) {
        throw new TypeError("Supabase did not return a complete session.");
    }

    const base = cookieBase(req);
    const accessOptions = { ...base };
    const refreshOptions = { ...base };

    if (persistent) {
        accessOptions.maxAge = Math.max(60, Number(session.expires_in) || 3600) * 1000;
        refreshOptions.maxAge = AUTH_SESSION_DAYS * 86400000;
    }

    res.cookie(AUTH_COOKIE_ACCESS, session.access_token, accessOptions);
    res.cookie(AUTH_COOKIE_REFRESH, session.refresh_token, refreshOptions);
    if (persistent) {
        res.cookie(AUTH_COOKIE_PERSIST, "1", {
            ...base,
            maxAge: AUTH_SESSION_DAYS * 86400000
        });
    } else {
        res.cookie(AUTH_COOKIE_PERSIST, "0", base);
    }
}

export function clearSupabaseSessionCookies(res, req) {
    const base = cookieBase(req);
    res.clearCookie(AUTH_COOKIE_ACCESS, base);
    res.clearCookie(AUTH_COOKIE_REFRESH, base);
    res.clearCookie(AUTH_COOKIE_PERSIST, base);
}

export function safeSupabaseUser(authUser, profile) {
    if (!authUser || !profile) return null;
    return {
        id: authUser.id,
        name: profile.display_name || "",
        username: profile.username || "",
        email: authUser.email || profile.email || "",
        standard: profile.standard || "",
        board: profile.board || "",
        school: profile.school || "",
        photo: profile.photo || "",
        timezone: profile.timezone || "Asia/Kolkata"
    };
}

export async function recordSupabaseConsent(userId, grantedAt = Math.floor(Date.now() / 1000)) {
    await supabaseRequest(
        "/rest/v1/privacy_consents?on_conflict=user_id,purpose,version",
        {
            method: "POST",
            admin: true,
            body: {
                user_id: userId,
                purpose: "core_service",
                version: CORE_SERVICE_CONSENT_VERSION,
                granted_at: grantedAt
            },
            headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }
        }
    );
}

export async function signUpWithSupabase({
    name,
    username,
    email,
    password,
    standard,
    board
}) {
    const existing = await findProfileByUsername(username);
    if (existing) {
        throw new SupabaseRequestError(409, "That username is already registered.", "USERNAME_EXISTS");
    }

    const authResult = await supabaseAuth.signUp(email, password, {
        display_name: name,
        username,
        standard,
        board,
        school: "",
        photo: "",
        timezone: "Asia/Kolkata"
    });

    const authUser = authResult?.user || (authResult?.id ? authResult : null);
    const session = authResult?.session || (
        authResult?.access_token && authResult?.refresh_token
            ? authResult
            : null
    );
    if (!authUser?.id) {
        throw new SupabaseRequestError(502, "Supabase did not create the account.", "SIGNUP_FAILED");
    }

    try {
        const profile = await upsertAuthProfile(authUser, {
            display_name: name,
            username,
            standard,
            board
        });
        await recordSupabaseConsent(authUser.id);
        return {
            user: safeSupabaseUser(authUser, profile),
            session,
            emailConfirmationRequired: !session
        };
    } catch (error) {
        try {
            await deleteAuthUser(authUser.id);
        } catch {
            // Keep the original provisioning error; do not log credentials or user payloads.
        }
        throw error;
    }
}

export async function signInWithSupabase(identifier, password) {
    const cleanIdentifier = identifier.trim();
    let email = cleanIdentifier.toLowerCase();

    if (!email.includes("@")) {
        const profile = await findProfileByUsername(cleanIdentifier);
        if (!profile?.email) {
            throw new SupabaseRequestError(401, "Email/username or password is incorrect.", "INVALID_CREDENTIALS");
        }
        email = profile.email;
    }

    const result = await supabaseAuth.signInWithPassword(email, password);
    const authUser = result?.user || null;
    const session = result?.session || (
        result?.access_token && result?.refresh_token
            ? result
            : null
    );
    if (!authUser?.id || !session) {
        throw new SupabaseRequestError(401, "Email/username or password is incorrect.", "INVALID_CREDENTIALS");
    }

    let profile = await getProfileById(authUser.id);
    if (!profile) {
        const metadata = authUser.user_metadata || {};
        profile = await upsertAuthProfile(authUser, {
            display_name: String(metadata.display_name || "").slice(0, 80),
            username: String(metadata.username || "").slice(0, 30),
            standard: String(metadata.standard || ""),
            board: String(metadata.board || "")
        });
    }

    return { user: safeSupabaseUser(authUser, profile), session };
}

export async function resolveSupabaseSession(req, res) {
    let accessToken = req.cookies?.[AUTH_COOKIE_ACCESS];
    const refreshToken = req.cookies?.[AUTH_COOKIE_REFRESH];

    if (!accessToken && !refreshToken) return null;

    let authUser = null;

    if (accessToken) {
        try {
            authUser = await supabaseAuth.getUser(accessToken);
        } catch (error) {
            if (!(error instanceof SupabaseRequestError) || error.status !== 401) {
                throw error;
            }
        }
    }

    if (!authUser && refreshToken) {
        try {
            const session = await supabaseAuth.refreshSession(refreshToken);
            accessToken = session.access_token;
            authUser = await supabaseAuth.getUser(accessToken);
            setSupabaseSessionCookies(
                res,
                req,
                session,
                req.cookies?.[AUTH_COOKIE_PERSIST] === "1"
            );
        } catch (error) {
            if (
                error instanceof SupabaseRequestError &&
                [400, 401, 403].includes(error.status)
            ) {
                clearSupabaseSessionCookies(res, req);
                return null;
            }
            throw error;
        }
    }

    if (!authUser?.id) {
        clearSupabaseSessionCookies(res, req);
        return null;
    }

    let profile = await getProfileById(authUser.id);
    if (!profile) {
        const metadata = authUser.user_metadata || {};
        profile = await upsertAuthProfile(authUser, {
            display_name: String(metadata.display_name || "").slice(0, 80),
            username: String(metadata.username || "").slice(0, 30),
            standard: String(metadata.standard || ""),
            board: String(metadata.board || "")
        });
    }

    return {
        user: safeSupabaseUser(authUser, profile),
        accessToken
    };
}
