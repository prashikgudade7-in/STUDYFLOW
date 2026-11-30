import { supabaseRequest } from "../config/supabase.js";

export const NOTIFICATION_PREFERENCES = Object.freeze([
    "study_reminders",
    "daily_goals",
    "challenge_updates",
    "achievement_notifications",
    "system_announcements"
]);

const preferenceByType = Object.freeze({
    study_reminder: "study_reminders",
    daily_goal: "daily_goals",
    challenge: "challenge_updates",
    achievement: "achievement_notifications",
    system: "system_announcements"
});

export const NOTIFICATION_ACTION_URLS = Object.freeze([
    "/#home", "/#challenge", "/#leaderboard", "/#stats", "/#settings"
]);

export async function createSupabaseNotificationFromEvent({
    userId,
    eventKey,
    type,
    title,
    message,
    priority = "normal",
    actionUrl = null,
    createdAt = Math.floor(Date.now() / 1000)
}) {
    const preference = preferenceByType[type];
    if (
        typeof userId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(userId) ||
        typeof eventKey !== "string" || !eventKey.trim() || eventKey.length > 160 ||
        !preference ||
        typeof title !== "string" || !title.trim() || title.length > 120 ||
        typeof message !== "string" || !message.trim() || message.length > 500 ||
        !["low", "normal", "high"].includes(priority) ||
        (actionUrl !== null && !NOTIFICATION_ACTION_URLS.includes(actionUrl)) ||
        !Number.isSafeInteger(createdAt)
    ) {
        throw new TypeError("Invalid notification event.");
    }

    const query = new URLSearchParams({
        select: preference,
        user_id: `eq.${userId}`,
        limit: "1"
    });
    const preferences = await supabaseRequest(
        `/rest/v1/notification_preferences?${query.toString()}`,
        { admin: true }
    );
    const enabled = Array.isArray(preferences) && preferences[0]?.[preference] === true;
    if (!enabled) return null;

    const rows = await supabaseRequest("/rest/v1/notifications?on_conflict=user_id,event_key", {
        method: "POST",
        admin: true,
        body: {
            user_id: userId,
            event_key: eventKey.trim(),
            type,
            title: title.trim(),
            message: message.trim(),
            priority,
            action_url: actionUrl,
            created_at: createdAt
        },
        headers: { Prefer: "resolution=ignore-duplicates,return=representation" }
    });
    return Array.isArray(rows) && rows[0] ? rows[0].id : null;
}

export async function getSupabaseNotificationPreferences(userId, accessToken) {
    const query = new URLSearchParams({
        select: NOTIFICATION_PREFERENCES.join(","),
        user_id: `eq.${userId}`,
        limit: "1"
    });
    const rows = await supabaseRequest(
        `/rest/v1/notification_preferences?${query.toString()}`,
        { accessToken }
    );
    return Object.fromEntries(
        NOTIFICATION_PREFERENCES.map(key => [
            key,
            Boolean(Array.isArray(rows) && rows[0]?.[key] === true)
        ])
    );
}
