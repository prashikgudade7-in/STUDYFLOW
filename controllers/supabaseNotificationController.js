import { supabaseRequest } from "../config/supabase.js";
import {
    NOTIFICATION_PREFERENCES,
    getSupabaseNotificationPreferences as readSupabaseNotificationPreferences
} from "../services/supabaseNotificationService.js";

const PAGE_SIZE = 50;
const FILTERS = Object.freeze({
    all: {},
    unread: { is_read: "eq.false" },
    important: { is_important: "eq.true" },
    system: { type: "eq.system" },
    study_reminders: { type: "eq.study_reminder" },
    challenges: { type: "eq.challenge" }
});

function makeQuery(values) {
    return new URLSearchParams(values).toString();
}

async function unreadCount(userId, accessToken) {
    const result = await supabaseRequest(
        `/rest/v1/notifications?${makeQuery({
            select: "id",
            user_id: `eq.${userId}`,
            is_read: "eq.false"
        })}`,
        {
            accessToken,
            returnMeta: true,
            headers: { Prefer: "count=exact" }
        }
    );
    const range = result.headers.get("content-range") || "";
    const total = Number(range.split("/").at(-1));
    return Number.isSafeInteger(total) && total >= 0
        ? total
        : (Array.isArray(result.data) ? result.data.length : 0);
}

function validId(id) {
    return typeof id === "string" && /^[1-9]\d{0,14}$/.test(id) &&
        Number.isSafeInteger(Number(id));
}

function hasUnexpectedBody(req) {
    return req.body !== undefined && (
        !req.body || typeof req.body !== "object" ||
        Array.isArray(req.body) || Object.keys(req.body).length > 0
    );
}

export async function getSupabaseNotifications(req, res, next) {
    try {
        const filter = req.query.filter === undefined ? "all" : req.query.filter;
        const pageValue = req.query.page === undefined ? "0" : req.query.page;
        const page = typeof pageValue === "string" && /^\d{1,5}$/.test(pageValue)
            ? Number(pageValue) : -1;

        if (!Object.hasOwn(FILTERS, filter) || !Number.isSafeInteger(page) ||
            page < 0 || page > 10000) {
            return res.status(400).json({ error: "Invalid notification filter." });
        }

        const query = {
            select: "id,type,title,message,priority,is_read,is_important,action_url,created_at",
            user_id: `eq.${req.user.id}`,
            order: "created_at.desc,id.desc",
            limit: String(PAGE_SIZE + 1),
            offset: String(page * PAGE_SIZE),
            ...FILTERS[filter]
        };
        const [rows, count] = await Promise.all([
            supabaseRequest(`/rest/v1/notifications?${makeQuery(query)}`, {
                accessToken: req.supabaseAccessToken
            }),
            unreadCount(req.user.id, req.supabaseAccessToken)
        ]);

        const list = Array.isArray(rows) ? rows : [];
        const hasMore = list.length > PAGE_SIZE;
        res.set("Cache-Control", "no-store");
        return res.json({
            notifications: list.slice(0, PAGE_SIZE),
            unread_count: count,
            has_more: hasMore,
            next_page: hasMore ? page + 1 : null
        });
    } catch (error) {
        return next(error);
    }
}

export async function getSupabaseUnreadCount(req, res, next) {
    try {
        const count = await unreadCount(req.user.id, req.supabaseAccessToken);
        res.set("Cache-Control", "no-store");
        return res.json({ unread_count: count });
    } catch (error) {
        return next(error);
    }
}

export async function markSupabaseNotificationRead(req, res, next) {
    if (!validId(req.params.id) || hasUnexpectedBody(req)) {
        return res.status(400).json({ error: "Invalid notification ID." });
    }
    try {
        const rows = await supabaseRequest(
            `/rest/v1/notifications?${makeQuery({
                id: `eq.${req.params.id}`,
                user_id: `eq.${req.user.id}`
            })}`,
            {
                method: "PATCH",
                accessToken: req.supabaseAccessToken,
                body: { is_read: true },
                headers: { Prefer: "return=representation" }
            }
        );
        if (!Array.isArray(rows) || rows.length !== 1) {
            return res.status(404).json({ error: "Notification not found." });
        }
        return res.json({
            ok: true,
            unread_count: await unreadCount(req.user.id, req.supabaseAccessToken)
        });
    } catch (error) {
        return next(error);
    }
}

export async function markAllSupabaseNotificationsRead(req, res, next) {
    if (hasUnexpectedBody(req)) {
        return res.status(400).json({ error: "Invalid notification request." });
    }
    try {
        await supabaseRequest(
            `/rest/v1/notifications?${makeQuery({
                user_id: `eq.${req.user.id}`,
                is_read: "eq.false"
            })}`,
            {
                method: "PATCH",
                accessToken: req.supabaseAccessToken,
                body: { is_read: true },
                headers: { Prefer: "return=minimal" }
            }
        );
        return res.json({ ok: true, unread_count: 0 });
    } catch (error) {
        return next(error);
    }
}

export async function deleteSupabaseNotification(req, res, next) {
    if (!validId(req.params.id) || hasUnexpectedBody(req)) {
        return res.status(400).json({ error: "Invalid notification ID." });
    }
    try {
        const rows = await supabaseRequest(
            `/rest/v1/notifications?${makeQuery({
                id: `eq.${req.params.id}`,
                user_id: `eq.${req.user.id}`
            })}`,
            {
                method: "DELETE",
                accessToken: req.supabaseAccessToken,
                headers: { Prefer: "return=representation" }
            }
        );
        if (!Array.isArray(rows) || rows.length !== 1) {
            return res.status(404).json({ error: "Notification not found." });
        }
        return res.json({
            ok: true,
            unread_count: await unreadCount(req.user.id, req.supabaseAccessToken)
        });
    } catch (error) {
        return next(error);
    }
}

export async function clearSupabaseNotifications(req, res, next) {
    if (hasUnexpectedBody(req)) {
        return res.status(400).json({ error: "Invalid notification request." });
    }
    try {
        const rows = await supabaseRequest(
            `/rest/v1/notifications?${makeQuery({ user_id: `eq.${req.user.id}` })}`,
            {
                method: "DELETE",
                accessToken: req.supabaseAccessToken,
                headers: { Prefer: "return=representation" }
            }
        );
        return res.json({
            ok: true,
            deleted: Array.isArray(rows) ? rows.length : 0,
            unread_count: 0
        });
    } catch (error) {
        return next(error);
    }
}

export async function setSupabaseNotificationImportant(req, res, next) {
    if (
        !validId(req.params.id) || !req.body ||
        typeof req.body !== "object" || Array.isArray(req.body) ||
        Object.keys(req.body).length !== 1 ||
        typeof req.body.is_important !== "boolean"
    ) {
        return res.status(400).json({ error: "Invalid important status." });
    }
    try {
        const rows = await supabaseRequest(
            `/rest/v1/notifications?${makeQuery({
                id: `eq.${req.params.id}`,
                user_id: `eq.${req.user.id}`
            })}`,
            {
                method: "PATCH",
                accessToken: req.supabaseAccessToken,
                body: { is_important: req.body.is_important },
                headers: { Prefer: "return=representation" }
            }
        );
        if (!Array.isArray(rows) || rows.length !== 1) {
            return res.status(404).json({ error: "Notification not found." });
        }
        return res.json({
            ok: true,
            is_important: req.body.is_important,
            unread_count: await unreadCount(req.user.id, req.supabaseAccessToken)
        });
    } catch (error) {
        return next(error);
    }
}

export async function getSupabaseNotificationPreferences(req, res, next) {
    try {
        res.set("Cache-Control", "no-store");
        return res.json({
            preferences: await readSupabaseNotificationPreferences(
                req.user.id,
                req.supabaseAccessToken
            )
        });
    } catch (error) {
        return next(error);
    }
}

export async function updateSupabaseNotificationPreferences(req, res, next) {
    const body = req.body;
    if (
        !body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== NOTIFICATION_PREFERENCES.length ||
        Object.keys(body).some(key => !NOTIFICATION_PREFERENCES.includes(key)) ||
        NOTIFICATION_PREFERENCES.some(key => typeof body[key] !== "boolean")
    ) {
        return res.status(400).json({ error: "Invalid notification preferences." });
    }

    try {
        await supabaseRequest("/rest/v1/notification_preferences?on_conflict=user_id", {
            method: "POST",
            accessToken: req.supabaseAccessToken,
            body: {
                user_id: req.user.id,
                ...body,
                updated_at: Math.floor(Date.now() / 1000)
            },
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" }
        });
        return res.json({
            ok: true,
            preferences: await readSupabaseNotificationPreferences(
                req.user.id,
                req.supabaseAccessToken
            )
        });
    } catch (error) {
        return next(error);
    }
}
