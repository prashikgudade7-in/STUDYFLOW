import test from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://example-project.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_only";
process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only";

const {
    supabaseRequest,
    SupabaseRequestError
} = await import("../config/supabase.js");
const {
    getOfficialChallengeDateKeys
} = await import("../services/supabaseChallengeService.js");
const {
    safeSupabaseUser
} = await import("../services/supabaseAuthService.js");

test("Supabase request uses the server-only key for privileged requests", async () => {
    const originalFetch = globalThis.fetch;
    let captured;
    globalThis.fetch = async (url, options) => {
        captured = { url, options };
        return new Response('[{"id":"sample"}]', {
            status: 200,
            headers: { "content-range": "0-0/4" }
        });
    };

    try {
        const result = await supabaseRequest("/rest/v1/profiles?select=id", {
            admin: true,
            returnMeta: true
        });
        assert.equal(captured.options.headers.apikey, "sb_secret_test_only");
        assert.equal(captured.options.headers.Authorization, "Bearer sb_secret_test_only");
        assert.deepEqual(result.data, [{ id: "sample" }]);
        assert.equal(result.headers.get("content-range"), "0-0/4");
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("Supabase API failures preserve status and code for safe mapping", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(
        JSON.stringify({ code: "invalid_credentials", msg: "Invalid login credentials" }),
        { status: 400, headers: { "content-type": "application/json" } }
    );

    try {
        await assert.rejects(
            () => supabaseRequest("/auth/v1/token?grant_type=password", {
                method: "POST",
                body: { email: "student@example.test", password: "not-a-real-password" }
            }),
            error => error instanceof SupabaseRequestError &&
                error.status === 400 &&
                error.code === "invalid_credentials"
        );
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("official challenge day keys follow the Asia/Kolkata midnight boundary", () => {
    const beforeMidnight = Math.floor(Date.parse("2026-11-30T18:29:59Z") / 1000);
    const atMidnight = Math.floor(Date.parse("2026-11-30T18:30:00Z") / 1000);

    assert.equal(getOfficialChallengeDateKeys(beforeMidnight).day, "2026-11-30");
    assert.equal(getOfficialChallengeDateKeys(atMidnight).day, "2026-12-01");
    assert.match(getOfficialChallengeDateKeys(atMidnight).week, /^\d{4}-W\d{2}$/);
});

test("Supabase user response exposes only the application profile fields", () => {
    const user = safeSupabaseUser(
        { id: "00000000-0000-4000-8000-000000000001", email: "student@example.test" },
        {
            display_name: "Student",
            username: "study_student",
            standard: "11",
            board: "Maharashtra State Board",
            school: "",
            photo: "",
            timezone: "Asia/Kolkata"
        }
    );

    assert.deepEqual(Object.keys(user), [
        "id", "name", "username", "email", "standard",
        "board", "school", "photo", "timezone"
    ]);
    assert.equal(user.email, "student@example.test");
});
