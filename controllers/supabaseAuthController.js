import {
    SupabaseRequestError,
    supabaseAuth
} from "../config/supabase.js";
import {
    signUpWithSupabase,
    signInWithSupabase,
    resolveSupabaseSession,
    setSupabaseSessionCookies,
    clearSupabaseSessionCookies,
    AUTH_COOKIE_ACCESS,
    AUTH_COOKIE_REFRESH
} from "../services/supabaseAuthService.js";

function sendAuthError(error, res, fallback = "Authentication failed.") {
    if (error instanceof SupabaseRequestError) {
        const status = error.status === 422 ? 409
            : error.status >= 400 && error.status < 500 ? error.status
                : 503;
        const message = error.code === "INVALID_CREDENTIALS"
            ? "Email/username or password is incorrect."
            : status === 409
                ? "That email or username is already registered."
                : status === 401
                    ? "Email/username or password is incorrect."
                    : status === 503
                        ? "Authentication service is temporarily unavailable."
                        : fallback;
        return res.status(status).json({ error: message });
    }

    console.error("Supabase authentication failed:", error?.name || "Error");
    return res.status(503).json({
        error: "Authentication service is temporarily unavailable."
    });
}

export async function getSupabaseMe(req, res) {
    try {
        const session = await resolveSupabaseSession(req, res);
        res.set("Cache-Control", "no-store");
        return res.json({ user: session?.user || null });
    } catch (error) {
        return sendAuthError(error, res);
    }
}

export async function signupWithSupabase(req, res) {
    const {
        name = "",
        username = "",
        email = "",
        password = "",
        standard = "",
        board = "",
        privacy_notice_acknowledged
    } = req.body || {};

    const cleanName = String(name).trim();
    const cleanUsername = String(username).trim();
    const cleanEmail = String(email).trim().toLowerCase();

    if (
        cleanName.length < 2 || cleanName.length > 80 ||
        cleanUsername.length < 3 || cleanUsername.length > 30 ||
        !/^[A-Za-z0-9_]+$/.test(cleanUsername) ||
        cleanEmail.length > 254 ||
        !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail) ||
        typeof password !== "string" || password.length < 8 || password.length > 128 ||
        privacy_notice_acknowledged !== true ||
        !["7", "8", "9", "10", "11", "12"].includes(String(standard)) ||
        !["CBSE", "ICSE", "Maharashtra State Board", "Other State Board", "Other"].includes(String(board))
    ) {
        return res.status(400).json({
            error: "Enter valid registration details, a password of at least 8 characters, and accept the core data-use purpose."
        });
    }

    try {
        const result = await signUpWithSupabase({
            name: cleanName,
            username: cleanUsername,
            email: cleanEmail,
            password,
            standard: String(standard),
            board: String(board)
        });

        if (result.session) {
            setSupabaseSessionCookies(res, req, result.session, true);
            return res.status(201).json({ user: result.user });
        }

        return res.status(202).json({
            user: null,
            email_confirmation_required: true,
            message: "Check your email to confirm your account, then sign in."
        });
    } catch (error) {
        return sendAuthError(error, res, "Could not create your account.");
    }
}

export async function loginWithSupabase(req, res) {
    const identifier = req.body?.identifier;
    const password = req.body?.password;
    const rememberMe = req.body?.remember_me !== false;

    if (
        typeof identifier !== "string" || !identifier.trim() || identifier.trim().length > 254 ||
        typeof password !== "string" || !password.length || password.length > 128 ||
        (req.body?.remember_me !== undefined && typeof req.body.remember_me !== "boolean")
    ) {
        return res.status(401).json({ error: "Email/username or password is incorrect." });
    }

    try {
        const result = await signInWithSupabase(identifier, password);
        setSupabaseSessionCookies(res, req, result.session, rememberMe);
        res.set("Cache-Control", "no-store");
        return res.json({ user: result.user });
    } catch (error) {
        return sendAuthError(error, res);
    }
}

export async function logoutFromSupabase(req, res) {
    const accessToken = req.cookies?.[AUTH_COOKIE_ACCESS];
    const refreshToken = req.cookies?.[AUTH_COOKIE_REFRESH];

    try {
        if (accessToken) {
            await supabaseAuth.signOut(accessToken);
        } else if (refreshToken) {
            const session = await supabaseAuth.refreshSession(refreshToken);
            await supabaseAuth.signOut(session.access_token);
        }
    } catch {
        // Clearing local cookies is still required when the remote session is already expired.
    }

    clearSupabaseSessionCookies(res, req);
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true });
}
