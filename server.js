import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieParser from "cookie-parser";

import {
    checkOrigin,
    validateOriginConfig
} from "./middleware/originMiddleware.js";
import {
    assertSupabaseConfig,
    supabaseRequest
} from "./config/supabase.js";
import { cleanupSupabaseChallengeData } from "./services/supabaseChallengeService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const trustedProxies = process.env.TRUST_PROXY;
const useSupabaseBackend = process.env.STUDYFLOW_BACKEND === "supabase";

if (trustedProxies) {
    if (trustedProxies.trim().toLowerCase() === "true") {
        throw new Error("TRUST_PROXY must name trusted proxy addresses or a hop count, not 'true'.");
    }

    const entries = trustedProxies.split(",").map(value => value.trim()).filter(Boolean);
    const trustSetting = entries.length === 1 && /^\d+$/.test(entries[0])
        ? Number(entries[0])
        : entries;

    app.set("trust proxy", trustSetting);
}

app.disable("x-powered-by");
app.use(cookieParser());

app.use((req, res, next) => {
    res.set({
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Content-Security-Policy":
            "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self';"
    });

    if (process.env.NODE_ENV === "production") {
        res.set("Strict-Transport-Security", "max-age=31536000");
    }
    next();
});

const api = express.Router();
api.use(checkOrigin);
api.use(express.json({ limit: "30mb" }));

if (useSupabaseBackend) {
    // The Supabase mode does not import or initialize the SQLite database.
    assertSupabaseConfig({ admin: true });

    api.get("/healthz", async (req, res) => {
        try {
            await supabaseRequest("/rest/v1/profiles?select=id&limit=1", { admin: true });
            return res.json({ status: "ok", backend: "supabase" });
        } catch (error) {
            console.error("Supabase health check failed:", error.name || "SupabaseError");
            return res.status(503).json({ status: "unavailable", backend: "supabase" });
        }
    });

    const { default: supabaseApiRoutes } = await import("./routes/supabaseApiRoutes.js");
    api.use("/", supabaseApiRoutes);
} else {
    // Legacy local-development mode. This remains the default until the Supabase
    // integration branch has passed its complete test and data-migration gates.
    const [
        { default: authRoutes },
        { default: userRoutes },
        { default: dataRoutes },
        { default: challengeRoutes },
        { default: notificationRoutes },
        { default: privacyRoutes },
        { default: pdfRoutes },
        { default: aiRoutes },
        { default: db, closeDatabase },
        { startSessionCleanup }
    ] = await Promise.all([
        import("./routes/authRoutes.js"),
        import("./routes/userRoutes.js"),
        import("./routes/dataRoutes.js"),
        import("./routes/challengeRoutes.js"),
        import("./routes/notificationRoutes.js"),
        import("./routes/privacyRoutes.js"),
        import("./routes/pdfRoutes.js"),
        import("./routes/aiRoutes.js"),
        import("./config/database.js"),
        import("./utils/sessionCleanup.js")
    ]);

    api.get("/healthz", (req, res) => {
        try {
            db.prepare("SELECT 1").get();
            return res.json({ status: "ok", backend: "sqlite" });
        } catch (error) {
            console.error("Health check failed:", error.name || "DatabaseError");
            return res.status(503).json({ status: "unavailable", backend: "sqlite" });
        }
    });

    api.use("/", authRoutes);
    api.use("/", userRoutes);
    api.use("/", dataRoutes);
    api.use("/", challengeRoutes);
    api.use("/", notificationRoutes);
    api.use("/", privacyRoutes);
    api.use("/", pdfRoutes);
    api.use("/", aiRoutes);

    app.locals.closeDatabase = closeDatabase;
    app.locals.cleanupTimer = startSessionCleanup();
}

let supabaseCleanupTimer = null;
if (useSupabaseBackend) {
    // Run once at startup, then hourly. The cleanup is best-effort and never
    // blocks serving requests.
    cleanupSupabaseChallengeData().catch(error => {
        console.error("Supabase challenge cleanup failed:", error.name || "Error");
    });
    supabaseCleanupTimer = setInterval(() => {
        cleanupSupabaseChallengeData().catch(error => {
            console.error("Supabase challenge cleanup failed:", error.name || "Error");
        });
    }, 60 * 60 * 1000);
    supabaseCleanupTimer.unref();
}

app.use("/api", api);

app.use(
    express.static(
        path.join(__dirname, "public"),
        { extensions: ["html"] }
    )
);

app.use((req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((err, req, res, next) => {
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600
        ? err.status
        : 500;

    console.error("Request failed:", err.name || "Error", status);
    res.status(status).json({
        error: status === 413
            ? "Request is too large."
            : "An unexpected server error occurred."
    });
});

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
}

validateOriginConfig();

const server = app.listen(PORT, () => {
    console.log(`STUDYFLOW listening on port ${PORT} using ${useSupabaseBackend ? "Supabase" : "SQLite"} backend.`);
});

let isShuttingDown = false;
function shutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`${signal} received. Shutting down STUDYFLOW...`);

    if (app.locals.cleanupTimer) clearInterval(app.locals.cleanupTimer);
    if (supabaseCleanupTimer) clearInterval(supabaseCleanupTimer);

    server.close(error => {
        try {
            if (typeof app.locals.closeDatabase === "function") {
                app.locals.closeDatabase();
            }
        } catch (dbError) {
            console.error("Database shutdown failed:", dbError.name || "Error");
            process.exitCode = 1;
        }

        if (error) {
            console.error("Server shutdown failed:", error.name || "Error");
            process.exitCode = 1;
        } else {
            console.log("STUDYFLOW server closed successfully.");
        }
    });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
