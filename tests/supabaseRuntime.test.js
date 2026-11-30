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
    getOfficialChallengeDateKeys,
    CHALLENGE_DURATION_SECONDS,
    CHALLENGE_ATTEMPT_TTL_SECONDS
} = await import("../services/supabaseChallengeService.js");
const {
    safeSupabaseUser,
    signInWithSupabase,
    signUpWithSupabase
} = await import("../services/supabaseAuthService.js");
const { default: supabaseApiRoutes } = await import("../routes/supabaseApiRoutes.js");
assert.ok(supabaseApiRoutes);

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
    assert.equal(CHALLENGE_DURATION_SECONDS, 120);
    assert.equal(CHALLENGE_ATTEMPT_TTL_SECONDS, 120);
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


test("Supabase password login normalizes the raw Auth REST token response", async () => {
    const originalFetch = globalThis.fetch;
    const profile = {
        id: "00000000-0000-4000-8000-000000000001",
        email: "student@example.test",
        username: "study_student",
        display_name: "Student",
        standard: "11",
        board: "Maharashtra State Board",
        school: "",
        photo: "",
        timezone: "Asia/Kolkata"
    };

    globalThis.fetch = async (url, options) => {
        const parsed = new URL(url);
        if (parsed.pathname.endsWith("/auth/v1/token")) {
            return new Response(JSON.stringify({
                access_token: "test-access-token",
                refresh_token: "test-refresh-token",
                expires_in: 3600,
                user: {
                    id: profile.id,
                    email: profile.email,
                    user_metadata: {}
                }
            }), { status: 200, headers: { "content-type": "application/json" } });
        }
        if (parsed.pathname.endsWith("/rest/v1/profiles") && options.method === "GET") {
            return new Response(JSON.stringify([profile]), {
                status: 200,
                headers: { "content-type": "application/json" }
            });
        }
        throw new Error(`Unexpected Supabase test request: ${parsed.pathname}`);
    };

    try {
        const result = await signInWithSupabase("study_student", "test-password");
        assert.equal(result.user.id, profile.id);
        assert.equal(result.session.access_token, "test-access-token");
        assert.equal(result.session.refresh_token, "test-refresh-token");
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("Supabase signup accepts email-confirmation responses without a session", async () => {
    const originalFetch = globalThis.fetch;
    const profile = {
        id: "00000000-0000-4000-8000-000000000002",
        email: "newstudent@example.test",
        username: "new_student",
        display_name: "New Student",
        standard: "11",
        board: "Maharashtra State Board",
        school: "",
        photo: "",
        timezone: "Asia/Kolkata"
    };

    globalThis.fetch = async (url, options) => {
        const parsed = new URL(url);
        if (parsed.pathname.endsWith("/rest/v1/profiles") && options.method === "GET") {
            return new Response("[]", { status: 200 });
        }
        if (parsed.pathname.endsWith("/auth/v1/signup")) {
            return new Response(JSON.stringify({
                user: {
                    id: profile.id,
                    email: profile.email,
                    user_metadata: {
                        display_name: profile.display_name,
                        username: profile.username,
                        standard: profile.standard,
                        board: profile.board
                    }
                }
            }), { status: 200, headers: { "content-type": "application/json" } });
        }
        if (parsed.pathname.endsWith("/rest/v1/profiles") && options.method === "POST") {
            return new Response(JSON.stringify([profile]), {
                status: 201,
                headers: { "content-type": "application/json" }
            });
        }
        if (parsed.pathname.endsWith("/rest/v1/privacy_consents")) {
            return new Response(null, { status: 204 });
        }
        throw new Error(`Unexpected Supabase test request: ${parsed.pathname}`);
    };

    try {
        const result = await signUpWithSupabase({
            name: "New Student",
            username: "new_student",
            email: "newstudent@example.test",
            password: "test-password",
            standard: "11",
            board: "Maharashtra State Board"
        });
        assert.equal(result.user.id, profile.id);
        assert.equal(result.session, null);
        assert.equal(result.emailConfirmationRequired, true);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
