import {
    ChallengeError,
    getOfficialChallengeDateKeys,
    startSupabaseChallenge,
    submitSupabaseChallengeAttempt,
    getSupabaseChallengeStatus,
    deleteSupabaseChallengeHistory,
    getSupabaseLeaderboard
} from "../services/supabaseChallengeService.js";

function sendChallengeError(error, res) {
    if (error instanceof ChallengeError) {
        return res.status(error.status).json({ error: error.message });
    }
    if (error?.code === "23505") {
        return res.status(409).json({
            error: "Your official challenge for today has already been submitted."
        });
    }
    throw error;
}

export async function startSupabaseChallengeController(req, res, next) {
    const body = req.body || {};
    const keys = Object.keys(body);
    if (
        !body || typeof body !== "object" || Array.isArray(body) ||
        keys.some(key => key !== "official") ||
        (body.official !== undefined && typeof body.official !== "boolean")
    ) {
        return res.status(400).json({ error: "Invalid challenge request." });
    }

    try {
        const attempt = await startSupabaseChallenge(req.user, body.official !== false);
        return res.status(201).json(attempt);
    } catch (error) {
        try { return sendChallengeError(error, res); }
        catch (unexpected) { return next(unexpected); }
    }
}

export async function submitSupabaseChallengeController(req, res, next) {
    const body = req.body || {};
    const keys = Object.keys(body);
    if (
        !body || typeof body !== "object" || Array.isArray(body) ||
        keys.length !== 2 || !keys.includes("attempt_id") || !keys.includes("answers") ||
        typeof body.attempt_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.attempt_id)
    ) {
        return res.status(400).json({ error: "Invalid challenge submission." });
    }

    try {
        const result = await submitSupabaseChallengeAttempt(
            req.user,
            body.attempt_id,
            body.answers
        );
        return res.status(201).json(result);
    } catch (error) {
        try { return sendChallengeError(error, res); }
        catch (unexpected) { return next(unexpected); }
    }
}

export async function getSupabaseChallengeStatusController(req, res, next) {
    try {
        res.set("Cache-Control", "no-store");
        return res.json(await getSupabaseChallengeStatus(req.user.id));
    } catch (error) {
        return next(error);
    }
}

export async function deleteSupabaseChallengeHistoryController(req, res, next) {
    const body = req.body;
    if (
        !body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== 1 || body.confirm !== true
    ) {
        return res.status(400).json({
            error: "Explicit confirmation is required to delete challenge history."
        });
    }

    try {
        const result = await deleteSupabaseChallengeHistory(req.user.id);
        res.set("Cache-Control", "no-store");
        return res.json(result);
    } catch (error) {
        return next(error);
    }
}

export async function getSupabaseLeaderboardController(req, res, next) {
    const period = String(req.query.period || "daily");
    const band = String(req.query.band || "all");
    if (!["daily", "weekly", "monthly"].includes(period)) {
        return res.status(400).json({ error: "Invalid leaderboard period." });
    }
    if (!["all", "7-8", "9-10", "11-12"].includes(band)) {
        return res.status(400).json({ error: "Invalid leaderboard class group." });
    }

    try {
        const entries = await getSupabaseLeaderboard(period, band, req.query.key);
        return res.json({
            entries,
            username: req.user.username
        });
    } catch (error) {
        if (error instanceof ChallengeError) {
            return res.status(error.status).json({ error: error.message });
        }
        return next(error);
    }
}
