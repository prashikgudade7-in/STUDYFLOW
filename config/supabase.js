const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/+$/, "");
const SUPABASE_PUBLISHABLE_KEY =
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
const SUPABASE_SECRET_KEY =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

export class SupabaseRequestError extends Error {
    constructor(status, message, code = "SUPABASE_ERROR") {
        super(message);
        this.name = "SupabaseRequestError";
        this.status = status;
        this.code = code;
    }
}

export function assertSupabaseConfig({ admin = false } = {}) {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
        throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required.");
    }

    if (admin && !SUPABASE_SECRET_KEY) {
        throw new Error("SUPABASE_SECRET_KEY is required for server-side account operations.");
    }
}

export function isSupabaseConfigured() {
    return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

export async function supabaseRequest(
    pathname,
    {
        method = "GET",
        body,
        accessToken,
        admin = false,
        returnMeta = false,
        headers: extraHeaders = {}
    } = {}
) {
    assertSupabaseConfig({ admin });
    const apiKey = admin ? SUPABASE_SECRET_KEY : SUPABASE_PUBLISHABLE_KEY;
    const headers = {
        apikey: apiKey,
        Authorization: `Bearer ${accessToken || apiKey}`,
        Accept: "application/json",
        ...extraHeaders
    };

    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response;
    try {
        response = await fetch(`${SUPABASE_URL}${pathname}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(12000)
        });
    } catch (error) {
        throw new SupabaseRequestError(503, "Supabase is temporarily unavailable.", "NETWORK_ERROR");
    }

    const raw = await response.text();
    let data = null;
    if (raw) {
        try {
            data = JSON.parse(raw);
        } catch {
            data = { message: "Supabase returned an invalid response." };
        }
    }

    if (!response.ok) {
        const message = typeof data?.msg === "string"
            ? data.msg
            : typeof data?.message === "string"
                ? data.message
                : "Supabase request failed.";
        const code = typeof data?.code === "string" ? data.code : "SUPABASE_ERROR";
        throw new SupabaseRequestError(response.status, message, code);
    }

    return returnMeta ? { data, headers: response.headers } : data;
}

export const supabaseAuth = Object.freeze({
    signUp: (email, password, metadata) =>
        supabaseRequest("/auth/v1/signup", {
            method: "POST",
            body: { email, password, data: metadata }
        }),

    signInWithPassword: (email, password) =>
        supabaseRequest("/auth/v1/token?grant_type=password", {
            method: "POST",
            body: { email, password }
        }),

    refreshSession: (refreshToken) =>
        supabaseRequest("/auth/v1/token?grant_type=refresh_token", {
            method: "POST",
            body: { refresh_token: refreshToken }
        }),

    getUser: (accessToken) =>
        supabaseRequest("/auth/v1/user", { accessToken }),

    signOut: (accessToken, scope = "local") =>
        supabaseRequest(`/auth/v1/logout?scope=${encodeURIComponent(scope)}`, {
            method: "POST",
            accessToken
        })
});

export async function findProfileByUsername(username) {
    const query = new URLSearchParams({
        select: "id,email,username,display_name,standard,board,school,photo,timezone",
        username: `ilike.${username}`,
        limit: "1"
    });
    const rows = await supabaseRequest(
        `/rest/v1/profiles?${query.toString()}`,
        { admin: true }
    );
    return Array.isArray(rows) ? rows[0] || null : null;
}

export async function upsertAuthProfile(authUser, profile) {
    if (!authUser?.id || !authUser?.email) {
        throw new TypeError("A verified Supabase Auth user is required.");
    }

    const payload = {
        id: authUser.id,
        email: authUser.email.toLowerCase(),
        username: profile.username,
        display_name: profile.display_name,
        standard: profile.standard,
        board: profile.board,
        school: profile.school || "",
        photo: profile.photo || "",
        timezone: profile.timezone || "Asia/Kolkata"
    };

    const rows = await supabaseRequest("/rest/v1/profiles?on_conflict=id", {
        method: "POST",
        admin: true,
        body: payload,
        headers: { Prefer: "resolution=merge-duplicates,return=representation" }
    });

    return Array.isArray(rows) ? rows[0] || null : null;
}

export async function getProfileById(userId) {
    const query = new URLSearchParams({
        select: "id,email,username,display_name,standard,board,school,photo,timezone,created_at",
        id: `eq.${userId}`,
        limit: "1"
    });
    const rows = await supabaseRequest(
        `/rest/v1/profiles?${query.toString()}`,
        { admin: true }
    );
    return Array.isArray(rows) ? rows[0] || null : null;
}

export async function deleteAuthUser(userId) {
    return supabaseRequest(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "DELETE",
        admin: true
    });
}
