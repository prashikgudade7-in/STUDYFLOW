import crypto from "node:crypto";
import {
    supabaseRequest,
    supabaseAuth,
    deleteAuthUser
} from "../config/supabase.js";
import {
    clearSupabaseSessionCookies
} from "../services/supabaseAuthService.js";

const MAX_RECORD_SIZE = 1024 * 1024;
const RECORD_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function query(values) {
    return new URLSearchParams(values).toString();
}

async function readRows(path, accessToken) {
    const rows = await supabaseRequest(path, { accessToken });
    return Array.isArray(rows) ? rows : [];
}

export async function getSupabaseData(req, res, next) {
    try {
        const rows = await readRows(
            `/rest/v1/study_records?${query({
                select: "id,kind,data,created_at,updated_at",
                user_id: `eq.${req.user.id}`,
                order: "updated_at.desc"
            })}`,
            req.supabaseAccessToken
        );
        return res.json({ records: rows });
    } catch (error) {
        return next(error);
    }
}

export async function saveSupabaseData(req, res, next) {
    try {
        const { kind, data = {} } = req.body || {};
        const id = req.body?.id === undefined
            ? crypto.randomBytes(12).toString("base64url")
            : req.body.id;
        const allowedKinds = [
            "task", "timetable", "event", "session",
            "goal", "saved_word", "achievement"
        ];

        if (
            !allowedKinds.includes(kind) ||
            typeof id !== "string" || !RECORD_ID_PATTERN.test(id) ||
            !data || typeof data !== "object" || Array.isArray(data)
        ) {
            return res.status(400).json({ error: "Invalid record." });
        }

        if (Buffer.byteLength(JSON.stringify(data), "utf8") > MAX_RECORD_SIZE) {
            return res.status(413).json({ error: "Record data exceeds the 1 MB limit." });
        }

        const timestamp = Math.floor(Date.now() / 1000);
        const existing = await readRows(
            `/rest/v1/study_records?${query({
                select: "id,created_at",
                id: `eq.${id}`,
                user_id: `eq.${req.user.id}`,
                limit: "1"
            })}`,
            req.supabaseAccessToken
        );

        let rows;
        if (existing.length) {
            rows = await supabaseRequest(
                `/rest/v1/study_records?${query({
                    id: `eq.${id}`,
                    user_id: `eq.${req.user.id}`
                })}`,
                {
                    method: "PATCH",
                    accessToken: req.supabaseAccessToken,
                    body: { kind, data, updated_at: timestamp },
                    headers: { Prefer: "return=representation" }
                }
            );
        } else {
            rows = await supabaseRequest("/rest/v1/study_records", {
                method: "POST",
                accessToken: req.supabaseAccessToken,
                body: {
                    id,
                    user_id: req.user.id,
                    kind,
                    data,
                    created_at: timestamp,
                    updated_at: timestamp
                },
                headers: { Prefer: "return=representation" }
            });
        }

        const saved = Array.isArray(rows) ? rows[0] : null;
        if (!saved) return res.status(409).json({ error: "Could not save this record." });
        return res.json(saved);
    } catch (error) {
        return next(error);
    }
}

export async function deleteSupabaseData(req, res, next) {
    try {
        if (req.query.id === undefined) {
            if (
                !req.body || typeof req.body !== "object" ||
                Array.isArray(req.body) ||
                Object.keys(req.body).length !== 1 ||
                req.body.confirm !== true
            ) {
                return res.status(400).json({
                    error: "Explicit confirmation is required to delete all study records."
                });
            }

            const rows = await readRows(
                `/rest/v1/study_records?${query({
                    select: "id",
                    user_id: `eq.${req.user.id}`
                })}`,
                req.supabaseAccessToken
            );

            await supabaseRequest(
                `/rest/v1/study_records?${query({ user_id: `eq.${req.user.id}` })}`,
                {
                    method: "DELETE",
                    accessToken: req.supabaseAccessToken,
                    headers: { Prefer: "return=minimal" }
                }
            );

            return res.json({ ok: true, deleted_records: rows.length });
        }

        const recordId = req.query.id;
        if (typeof recordId !== "string" || !RECORD_ID_PATTERN.test(recordId)) {
            return res.status(400).json({ error: "Invalid record ID." });
        }

        await supabaseRequest(
            `/rest/v1/study_records?${query({
                id: `eq.${recordId}`,
                user_id: `eq.${req.user.id}`
            })}`,
            {
                method: "DELETE",
                accessToken: req.supabaseAccessToken,
                headers: { Prefer: "return=minimal" }
            }
        );
        return res.json({ ok: true });
    } catch (error) {
        return next(error);
    }
}

export async function exportSupabaseAccountData(req, res, next) {
    try {
        const token = req.supabaseAccessToken;
        const userId = req.user.id;
        const paths = {
            profile: `/rest/v1/profiles?${query({ select: "id,email,username,display_name,standard,board,school,photo,timezone,created_at", id: `eq.${userId}`, limit: "1" })}`,
            records: `/rest/v1/study_records?${query({ select: "id,kind,data,created_at,updated_at", user_id: `eq.${userId}`, order: "created_at.asc,id.asc" })}`,
            challengeHistory: `/rest/v1/challenge_attempts?${query({ select: "band,day_key,week_key,month_key,score,correct,total,elapsed,official,created_at", user_id: `eq.${userId}`, order: "created_at.asc,id.asc" })}`,
            challengeClaims: `/rest/v1/challenge_daily_claims?${query({ select: "day_key,claimed_at", user_id: `eq.${userId}`, order: "day_key.asc" })}`,
            notifications: `/rest/v1/notifications?${query({ select: "id,type,title,message,priority,is_read,is_important,action_url,created_at", user_id: `eq.${userId}`, order: "created_at.asc,id.asc" })}`,
            preferences: `/rest/v1/notification_preferences?${query({ select: "study_reminders,daily_goals,challenge_updates,achievement_notifications,system_announcements", user_id: `eq.${userId}`, limit: "1" })}`,
            consents: `/rest/v1/privacy_consents?${query({ select: "purpose,version,granted_at", user_id: `eq.${userId}`, order: "granted_at.asc,id.asc" })}`
        };

        const [profile, records, challengeHistory, challengeClaims, notifications, preferences, consents] =
            await Promise.all(Object.values(paths).map(path => readRows(path, token)));

        if (!profile[0]) {
            return res.status(404).json({ error: "Account not found." });
        }

        const notificationPreferences = Object.fromEntries([
            "study_reminders", "daily_goals", "challenge_updates",
            "achievement_notifications", "system_announcements"
        ].map(key => [key, Boolean(preferences[0]?.[key] ?? false)]));

        res.set("Cache-Control", "no-store");
        return res.json({
            exported_at: Math.floor(Date.now() / 1000),
            user: {
                id: profile[0].id,
                full_name: profile[0].display_name,
                username: profile[0].username,
                email: profile[0].email,
                standard: profile[0].standard,
                board: profile[0].board,
                school: profile[0].school,
                photo: profile[0].photo,
                timezone: profile[0].timezone,
                created_at: profile[0].created_at
            },
            records,
            challenge_history: challengeHistory,
            challenge_daily_claims: challengeClaims,
            notifications,
            notification_preferences: notificationPreferences,
            privacy_consents: consents
        });
    } catch (error) {
        return next(error);
    }
}

export async function deleteSupabaseAccount(req, res, next) {
    const password = req.body?.password;
    if (typeof password !== "string" || !password.length || password.length > 128) {
        return res.status(400).json({ error: "Enter your current password to delete this account." });
    }

    try {
        // Re-authenticate, revoke all refreshable sessions, then delete the Auth user.
        const verifiedSession = await supabaseAuth.signInWithPassword(req.user.email, password);
        if (!verifiedSession?.session?.access_token) {
            return res.status(401).json({
                error: "Password is incorrect or the account no longer exists."
            });
        }
        await supabaseAuth.signOut(verifiedSession.session.access_token, "global");
        await deleteAuthUser(req.user.id);
        clearSupabaseSessionCookies(res, req);
        res.set("Cache-Control", "no-store");
        return res.json({ ok: true });
    } catch (error) {
        if (error?.status === 400 || error?.status === 401) {
            return res.status(401).json({
                error: "Password is incorrect or the account no longer exists."
            });
        }
        return next(error);
    }
}
