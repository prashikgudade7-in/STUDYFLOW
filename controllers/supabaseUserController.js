import { supabaseRequest } from "../config/supabase.js";
import { safeSupabaseUser } from "../services/supabaseAuthService.js";

export async function updateSupabaseProfile(req, res, next) {
    try {
        const fields = {
            display_name: String(req.body?.name ?? req.user.name).trim(),
            school: String(req.body?.school ?? req.user.school).trim(),
            timezone: String(req.body?.timezone ?? req.user.timezone).trim(),
            photo: String(req.body?.photo ?? req.user.photo).trim(),
            standard: String(req.body?.standard ?? req.user.standard),
            board: String(req.body?.board ?? req.user.board)
        };

        if (
            fields.display_name.length < 2 ||
            fields.display_name.length > 80 ||
            fields.photo.length > 500000 ||
            !["7", "8", "9", "10", "11", "12"].includes(fields.standard) ||
            !["CBSE", "ICSE", "Maharashtra State Board", "Other State Board", "Other"].includes(fields.board) ||
            fields.school.length > 160 ||
            fields.timezone.length > 80
        ) {
            return res.status(400).json({
                error: "Check your name, school, timezone, class, board or profile photo size."
            });
        }

        const rows = await supabaseRequest(
            `/rest/v1/profiles?id=eq.${encodeURIComponent(req.user.id)}`,
            {
                method: "PATCH",
                accessToken: req.supabaseAccessToken,
                body: fields,
                headers: { Prefer: "return=representation" }
            }
        );

        const profile = Array.isArray(rows) ? rows[0] : null;
        if (!profile) return res.status(404).json({ error: "User profile not found." });

        return res.json({
            user: {
                ...req.user,
                name: profile.display_name,
                school: profile.school,
                timezone: profile.timezone,
                photo: profile.photo,
                standard: profile.standard,
                board: profile.board
            }
        });
    } catch (error) {
        return next(error);
    }
}
