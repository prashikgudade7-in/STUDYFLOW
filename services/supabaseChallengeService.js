import crypto from "node:crypto";
import { supabaseRequest } from "../config/supabase.js";
import { questionBank } from "./challengeQuestionBank.js";
import { createSupabaseNotificationFromEvent } from "./supabaseNotificationService.js";

export const CHALLENGE_DURATION_SECONDS = 120;
export const CHALLENGE_ATTEMPT_TTL_SECONDS = 180;
export const CHALLENGE_QUESTION_COUNT = 15;
export const CHALLENGE_TIME_ZONE = "Asia/Kolkata";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: CHALLENGE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});

export class ChallengeError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function query(values) {
    return new URLSearchParams(values).toString();
}

function classBand(standard) {
    const grade = Number(standard);
    if (grade >= 7 && grade <= 8) return "7-8";
    if (grade >= 9 && grade <= 10) return "9-10";
    if (grade >= 11 && grade <= 12) return "11-12";
    throw new ChallengeError(400, "The account has an unsupported class.");
}

export function getOfficialChallengeDateKeys(timestamp = Math.floor(Date.now() / 1000)) {
    const date = new Date(timestamp * 1000);
    const parts = Object.fromEntries(
        dateFormatter.formatToParts(date)
            .filter(part => part.type !== "literal")
            .map(part => [part.type, part.value])
    );
    const year = Number(parts.year);
    const month = Number(parts.month);
    const day = Number(parts.day);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    const weekStartDate = new Date(utcDate);
    const isoDay = utcDate.getUTCDay() || 7;

    weekStartDate.setUTCDate(
        weekStartDate.getUTCDate() - ((weekStartDate.getUTCDay() + 6) % 7)
    );
    utcDate.setUTCDate(utcDate.getUTCDate() + 4 - isoDay);
    const isoYear = utcDate.getUTCFullYear();
    const yearStart = Date.UTC(isoYear, 0, 1);
    const week = Math.ceil(((utcDate.getTime() - yearStart) / 86400000 + 1) / 7);
    const legacyWeek = [
        weekStartDate.getUTCFullYear(),
        String(weekStartDate.getUTCMonth() + 1).padStart(2, "0"),
        String(weekStartDate.getUTCDate()).padStart(2, "0")
    ].join("-");

    return {
        day: `${parts.year}-${parts.month}-${parts.day}`,
        week: `${isoYear}-W${String(week).padStart(2, "0")}`,
        month: `${parts.year}-${parts.month}`,
        legacyWeek
    };
}

function shuffledQuestions(band) {
    const source = questionBank[band].slice();
    for (let index = source.length - 1; index > 0; index -= 1) {
        const other = crypto.randomInt(index + 1);
        [source[index], source[other]] = [source[other], source[index]];
    }
    return source.slice(0, CHALLENGE_QUESTION_COUNT).map(
        ([, prompt, options, correctIndex]) => ({ prompt, options, correctIndex })
    );
}

function publicAttempt(attempt, timestamp) {
    const questions = Array.isArray(attempt.questions_json)
        ? attempt.questions_json
        : JSON.parse(attempt.questions_json);
    const elapsed = Math.max(0, timestamp - Number(attempt.created_at));
    return {
        attempt_id: attempt.attempt_id,
        official: Boolean(attempt.official),
        duration_seconds: CHALLENGE_DURATION_SECONDS,
        remaining_seconds: Math.max(0, CHALLENGE_DURATION_SECONDS - elapsed),
        questions: questions.map(({ prompt, options }) => ({ prompt, options }))
    };
}

async function expireUserPendingSessions(userId, timestamp, dayKey) {
    await supabaseRequest(
        `/rest/v1/challenge_sessions?${query({
            user_id: `eq.${userId}`,
            status: "eq.pending",
            or: `(expires_at.lte.${timestamp},day_key.neq.${dayKey})`
        })}`,
        {
            method: "PATCH",
            admin: true,
            body: { status: "expired" },
            headers: { Prefer: "return=minimal" }
        }
    );
}

async function rows(path) {
    const result = await supabaseRequest(path, { admin: true });
    return Array.isArray(result) ? result : [];
}

export async function startSupabaseChallenge(user, official = true, timestamp = Math.floor(Date.now() / 1000)) {
    const band = classBand(user.standard);
    const dates = getOfficialChallengeDateKeys(timestamp);
    await expireUserPendingSessions(user.id, timestamp, dates.day);

    if (official) {
        const [claims, attempts] = await Promise.all([
            rows(`/rest/v1/challenge_daily_claims?${query({
                select: "user_id",
                user_id: `eq.${user.id}`,
                day_key: `eq.${dates.day}`,
                limit: "1"
            })}`),
            rows(`/rest/v1/challenge_attempts?${query({
                select: "id",
                user_id: `eq.${user.id}`,
                day_key: `eq.${dates.day}`,
                official: "eq.true",
                limit: "1"
            })}`)
        ]);
        if (claims.length || attempts.length) {
            throw new ChallengeError(409, "Your official challenge for today has already been submitted.");
        }
    }

    const pending = await rows(`/rest/v1/challenge_sessions?${query({
        select: "*",
        user_id: `eq.${user.id}`,
        status: "eq.pending",
        limit: "1"
    })}`);
    if (pending[0]) {
        if (Boolean(pending[0].official) !== Boolean(official)) {
            throw new ChallengeError(409, "Another challenge attempt is already in progress.");
        }
        return publicAttempt(pending[0], timestamp);
    }

    const attempt = {
        attempt_id: crypto.randomUUID(),
        user_id: user.id,
        band,
        day_key: dates.day,
        week_key: dates.week,
        month_key: dates.month,
        questions_json: shuffledQuestions(band),
        official: Boolean(official),
        created_at: timestamp,
        expires_at: timestamp + CHALLENGE_ATTEMPT_TTL_SECONDS,
        status: "pending"
    };

    try {
        const inserted = await supabaseRequest("/rest/v1/challenge_sessions", {
            method: "POST",
            admin: true,
            body: attempt,
            headers: { Prefer: "return=representation" }
        });
        if (!Array.isArray(inserted) || !inserted[0]) {
            throw new ChallengeError(503, "Could not start the challenge. Please try again.");
        }
        return publicAttempt(inserted[0], timestamp);
    } catch (error) {
        if (error?.code === "23505") {
            throw new ChallengeError(409, "Another challenge attempt is already in progress.");
        }
        throw error;
    }
}

export async function getSupabaseChallengeStatus(userId, timestamp = Math.floor(Date.now() / 1000)) {
    const dates = getOfficialChallengeDateKeys(timestamp);
    await expireUserPendingSessions(userId, timestamp, dates.day);

    const [attempts, claims, pending] = await Promise.all([
        rows(`/rest/v1/challenge_attempts?${query({
            select: "score,correct,total,elapsed",
            user_id: `eq.${userId}`,
            day_key: `eq.${dates.day}`,
            official: "eq.true",
            limit: "1"
        })}`),
        rows(`/rest/v1/challenge_daily_claims?${query({
            select: "day_key",
            user_id: `eq.${userId}`,
            day_key: `eq.${dates.day}`,
            limit: "1"
        })}`),
        rows(`/rest/v1/challenge_sessions?${query({
            select: "attempt_id,official,created_at,expires_at,questions_json",
            user_id: `eq.${userId}`,
            status: "eq.pending",
            limit: "1"
        })}`)
    ]);

    return {
        completed: Boolean(attempts[0] || claims[0]),
        result: attempts[0] || null,
        attempt: pending[0] ? publicAttempt(pending[0], timestamp) : null
    };
}

export async function submitSupabaseChallengeAttempt(user, attemptId, answers, timestamp = Math.floor(Date.now() / 1000)) {
    const found = await rows(`/rest/v1/challenge_sessions?${query({
        select: "*",
        attempt_id: `eq.${attemptId}`,
        user_id: `eq.${user.id}`,
        limit: "1"
    })}`);
    const attempt = found[0];

    if (!attempt) throw new ChallengeError(404, "Challenge attempt not found.");
    if (attempt.status !== "pending") {
        throw new ChallengeError(409, "This challenge attempt has already been used.");
    }
    if (Number(attempt.expires_at) <= timestamp) {
        await supabaseRequest(`/rest/v1/challenge_sessions?${query({
            attempt_id: `eq.${attemptId}`,
            user_id: `eq.${user.id}`,
            status: "eq.pending"
        })}`, {
            method: "PATCH", admin: true, body: { status: "expired" },
            headers: { Prefer: "return=minimal" }
        });
        throw new ChallengeError(410, "This challenge attempt has expired.");
    }

    const dates = getOfficialChallengeDateKeys(timestamp);
    if (attempt.day_key !== dates.day) {
        await supabaseRequest(`/rest/v1/challenge_sessions?${query({
            attempt_id: `eq.${attemptId}`,
            user_id: `eq.${user.id}`,
            status: "eq.pending"
        })}`, {
            method: "PATCH", admin: true, body: { status: "expired" },
            headers: { Prefer: "return=minimal" }
        });
        throw new ChallengeError(410, "This challenge attempt expired at the IST daily reset.");
    }

    const questions = Array.isArray(attempt.questions_json)
        ? attempt.questions_json
        : JSON.parse(attempt.questions_json);
    if (
        !Array.isArray(answers) ||
        answers.length !== questions.length ||
        answers.some((answer, index) => (
            answer !== null &&
            (!Number.isInteger(answer) || answer < 0 || answer >= questions[index].options.length)
        ))
    ) {
        throw new ChallengeError(400, "Submit one valid answer selection for each question.");
    }

    const currentBand = classBand(user.standard);
    if (currentBand !== attempt.band) {
        await supabaseRequest(`/rest/v1/challenge_sessions?${query({
            attempt_id: `eq.${attemptId}`,
            user_id: `eq.${user.id}`,
            status: "eq.pending"
        })}`, {
            method: "PATCH", admin: true, body: { status: "expired" },
            headers: { Prefer: "return=minimal" }
        });
        throw new ChallengeError(409, "Your class changed during this attempt. Start a new challenge.");
    }

    const consumed = await supabaseRequest(`/rest/v1/challenge_sessions?${query({
        attempt_id: `eq.${attemptId}`,
        user_id: `eq.${user.id}`,
        status: "eq.pending",
        expires_at: `gt.${timestamp}`
    })}`, {
        method: "PATCH",
        admin: true,
        body: { status: "consumed", submitted_at: timestamp },
        headers: { Prefer: "return=representation" }
    });
    if (!Array.isArray(consumed) || consumed.length !== 1) {
        throw new ChallengeError(409, "This challenge attempt is no longer available.");
    }

    const correct = answers.reduce(
        (count, answer, index) =>
            count + Number(answer !== null && answer === questions[index].correctIndex),
        0
    );
    const elapsed = Math.max(1, Math.min(
        CHALLENGE_DURATION_SECONDS,
        timestamp - Number(attempt.created_at)
    ));

    if (attempt.official) {
        try {
            await supabaseRequest("/rest/v1/challenge_attempts", {
                method: "POST",
                admin: true,
                body: {
                    user_id: user.id,
                    band: currentBand,
                    day_key: dates.day,
                    week_key: dates.week,
                    month_key: dates.month,
                    score: correct,
                    correct,
                    total: questions.length,
                    elapsed,
                    official: true,
                    created_at: timestamp
                },
                headers: { Prefer: "return=minimal" }
            });
        } catch (error) {
            if (error?.code === "23505") {
                throw new ChallengeError(409, "Your official challenge for today has already been submitted.");
            }
            throw error;
        }

        await supabaseRequest("/rest/v1/challenge_daily_claims?on_conflict=user_id,day_key", {
            method: "POST",
            admin: true,
            body: { user_id: user.id, day_key: dates.day, claimed_at: timestamp },
            headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }
        });

        try {
            await createSupabaseNotificationFromEvent({
                userId: user.id,
                eventKey: `challenge:${attemptId}`,
                type: "challenge",
                title: "Your challenge result is ready",
                message: `You scored ${correct} out of ${questions.length} in today's challenge.`,
                actionUrl: "/#challenge",
                createdAt: timestamp
            });
        } catch (error) {
            // A notification failure must not hide a successfully persisted challenge result.
            console.error("Supabase challenge notification failed:", error?.name || "Error");
        }
    }

    return {
        result: {
            ok: true,
            official: Boolean(attempt.official),
            score: correct,
            correct,
            total: questions.length,
            elapsed
        }
    };
}

export async function deleteSupabaseChallengeHistory(userId, timestamp = Math.floor(Date.now() / 1000)) {
    const currentDay = getOfficialChallengeDateKeys(timestamp).day;
    const todayAttempts = await rows(`/rest/v1/challenge_attempts?${query({
        select: "user_id,day_key,created_at",
        user_id: `eq.${userId}`,
        official: "eq.true",
        day_key: `eq.${currentDay}`
    })}`);

    if (todayAttempts.length) {
        await supabaseRequest("/rest/v1/challenge_daily_claims?on_conflict=user_id,day_key", {
            method: "POST",
            admin: true,
            body: {
                user_id: userId,
                day_key: currentDay,
                claimed_at: Math.min(...todayAttempts.map(row => Number(row.created_at)))
            },
            headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }
        });
    }

    const [attempts, stats, sessions] = await Promise.all([
        supabaseRequest(`/rest/v1/challenge_attempts?${query({ user_id: `eq.${userId}` })}`, {
            method: "DELETE", admin: true, headers: { Prefer: "return=representation" }
        }),
        supabaseRequest(`/rest/v1/study_records?${query({
            user_id: `eq.${userId}`,
            kind: "eq.achievement",
            id: "eq.challenge_stats"
        })}`, {
            method: "DELETE", admin: true, headers: { Prefer: "return=representation" }
        }),
        supabaseRequest(`/rest/v1/challenge_sessions?${query({ user_id: `eq.${userId}` })}`, {
            method: "DELETE", admin: true, headers: { Prefer: "return=representation" }
        })
    ]);

    await Promise.all([
        supabaseRequest(`/rest/v1/notifications?${query({
            user_id: `eq.${userId}`, type: "eq.challenge"
        })}`, { method: "DELETE", admin: true, headers: { Prefer: "return=minimal" } }),
        supabaseRequest(`/rest/v1/challenge_daily_claims?${query({
            user_id: `eq.${userId}`, day_key: `neq.${currentDay}`
        })}`, { method: "DELETE", admin: true, headers: { Prefer: "return=minimal" } })
    ]);

    return {
        deleted_attempts: Array.isArray(attempts) ? attempts.length : 0,
        deleted_attempts_in_progress: Array.isArray(sessions) ? sessions.length : 0,
        deleted_challenge_stats: Array.isArray(stats) ? stats.length : 0
    };
}

export async function getSupabaseLeaderboard(period, band, requestedKey, timestamp = Math.floor(Date.now() / 1000)) {
    const dates = getOfficialChallengeDateKeys(timestamp);
    const columns = { daily: "day_key", weekly: "week_key", monthly: "month_key" };
    const column = columns[period];
    if (!column) throw new ChallengeError(400, "Invalid leaderboard period.");
    if (!["all", "7-8", "9-10", "11-12"].includes(band)) {
        throw new ChallengeError(400, "Invalid leaderboard class group.");
    }

    const defaultKeys = period === "weekly"
        ? [dates.week, dates.legacyWeek]
        : [period === "daily" ? dates.day : dates.month];
    const keys = requestedKey === undefined ? defaultKeys : [String(requestedKey)];
    const keyFilter = keys.length === 1
        ? `eq.${keys[0]}`
        : `in.(${keys.join(",")})`;

    const filters = {
        select: "user_id,score,correct,total,elapsed",
        [column]: keyFilter,
        official: "eq.true",
        order: "score.desc,correct.desc,elapsed.asc",
        limit: "1000"
    };
    if (band !== "all") filters.band = `eq.${band}`;

    const attempts = await rows(`/rest/v1/challenge_attempts?${query(filters)}`);
    const totals = new Map();
    for (const row of attempts) {
        const current = totals.get(row.user_id) || {
            user_id: row.user_id, score: 0, correct: 0, total: 0, elapsed: Number.MAX_SAFE_INTEGER
        };
        current.score += Number(row.score);
        current.correct += Number(row.correct);
        current.total += Number(row.total);
        current.elapsed = Math.min(current.elapsed, Number(row.elapsed));
        totals.set(row.user_id, current);
    }

    const users = [...totals.keys()];
    if (!users.length) return [];
    const profileRows = await rows(`/rest/v1/profiles?${query({
        select: "id,username,standard,photo",
        id: `in.(${users.join(",")})`
    })}`);
    const profileById = new Map(profileRows.map(profile => [profile.id, profile]));

    return [...totals.values()]
        .map(row => {
            const profile = profileById.get(row.user_id);
            return profile ? {
                username: profile.username,
                standard: profile.standard,
                photo: profile.photo,
                score: row.score,
                correct: row.correct,
                total: row.total,
                elapsed: row.elapsed
            } : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score || b.correct - a.correct || a.elapsed - b.elapsed)
        .slice(0, 100);
}

export async function cleanupSupabaseChallengeData(timestamp = Math.floor(Date.now() / 1000)) {
    const currentDay = getOfficialChallengeDateKeys(timestamp).day;
    const [sessions, claims] = await Promise.all([
        supabaseRequest(`/rest/v1/challenge_sessions?${query({
            expires_at: `lte.${timestamp}`
        })}`, { method: "DELETE", admin: true, headers: { Prefer: "return=representation" } }),
        supabaseRequest(`/rest/v1/challenge_daily_claims?${query({
            day_key: `neq.${currentDay}`
        })}`, { method: "DELETE", admin: true, headers: { Prefer: "return=representation" } })
    ]);
    return {
        sessions: Array.isArray(sessions) ? sessions.length : 0,
        claims: Array.isArray(claims) ? claims.length : 0
    };
}
