import { supabaseRequest } from "../config/supabase.js";
import { CORE_SERVICE_CONSENT_VERSION } from "../services/supabaseAuthService.js";

export async function getSupabasePrivacyConsent(req, res, next) {
    try {
        const query = new URLSearchParams({
            select: "purpose,version,granted_at",
            user_id: `eq.${req.user.id}`,
            purpose: "eq.core_service",
            version: `eq.${CORE_SERVICE_CONSENT_VERSION}`,
            limit: "1"
        });
        const rows = await supabaseRequest(
            `/rest/v1/privacy_consents?${query.toString()}`,
            { accessToken: req.supabaseAccessToken }
        );
        res.set("Cache-Control", "no-store");
        return res.json({
            current_version: CORE_SERVICE_CONSENT_VERSION,
            consent: Array.isArray(rows) ? rows[0] || null : null
        });
    } catch (error) {
        return next(error);
    }
}

export async function acceptSupabasePrivacyConsent(req, res, next) {
    const body = req.body;
    if (
        !body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== 1 || body.accepted !== true
    ) {
        return res.status(400).json({
            error: "Explicit acceptance of the core service data-use notice is required."
        });
    }

    try {
        await supabaseRequest("/rest/v1/privacy_consents?on_conflict=user_id,purpose,version", {
            method: "POST",
            accessToken: req.supabaseAccessToken,
            body: {
                user_id: req.user.id,
                purpose: "core_service",
                version: CORE_SERVICE_CONSENT_VERSION,
                granted_at: Math.floor(Date.now() / 1000)
            },
            headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }
        });
        return getSupabasePrivacyConsent(req, res, next);
    } catch (error) {
        return next(error);
    }
}
