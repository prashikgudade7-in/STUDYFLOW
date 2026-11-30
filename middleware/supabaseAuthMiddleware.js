import {
    resolveSupabaseSession
} from "../services/supabaseAuthService.js";

export async function supabaseAuth(req, res, next) {
    try {
        const session = await resolveSupabaseSession(req, res);
        if (!session?.user) {
            return res.status(401).json({ error: "Please sign in to continue." });
        }

        req.user = session.user;
        req.supabaseAccessToken = session.accessToken;
        return next();
    } catch (error) {
        return next(error);
    }
}

export async function optionalSupabaseAuth(req, res, next) {
    try {
        const session = await resolveSupabaseSession(req, res);
        req.user = session?.user || null;
        req.supabaseAccessToken = session?.accessToken || null;
        return next();
    } catch (error) {
        return next(error);
    }
}
