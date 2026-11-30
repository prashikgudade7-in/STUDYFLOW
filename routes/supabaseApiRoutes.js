import express from "express";

import {
    getSupabaseMe,
    signupWithSupabase,
    loginWithSupabase,
    logoutFromSupabase
} from "../controllers/supabaseAuthController.js";
import {
    getSupabaseData,
    saveSupabaseData,
    deleteSupabaseData,
    exportSupabaseAccountData,
    deleteSupabaseAccount
} from "../controllers/supabaseDataController.js";
import { updateSupabaseProfile } from "../controllers/supabaseUserController.js";
import {
    getSupabasePrivacyConsent,
    acceptSupabasePrivacyConsent
} from "../controllers/supabasePrivacyController.js";
import {
    getSupabaseNotifications,
    getSupabaseUnreadCount,
    markSupabaseNotificationRead,
    markAllSupabaseNotificationsRead,
    deleteSupabaseNotification,
    clearSupabaseNotifications,
    setSupabaseNotificationImportant,
    getSupabaseNotificationPreferences,
    updateSupabaseNotificationPreferences
} from "../controllers/supabaseNotificationController.js";
import {
    startSupabaseChallengeController,
    submitSupabaseChallengeController,
    getSupabaseChallengeStatusController,
    deleteSupabaseChallengeHistoryController,
    getSupabaseLeaderboardController
} from "../controllers/supabaseChallengeController.js";
import {
    generateAIResponse,
    getAIApprovalStatus,
    testAIProviderConnection
} from "../controllers/aiController.js";
import { extractPdfText } from "../controllers/pdfController.js";
import { supabaseAuth } from "../middleware/supabaseAuthMiddleware.js";
import {
    loginLimiter,
    signupLimiter,
    accountExportLimiter,
    accountDeletionLimiter,
    userDataDeletionLimiter,
    challengeLimiter,
    challengeStartLimiter,
    challengeHistoryDeletionLimiter,
    notificationLimiter,
    pdfLimiter,
    aiLimiter
} from "../middleware/rateLimitMiddleware.js";

const router = express.Router();

// Authentication endpoints preserve the existing frontend API contract.
router.get("/me", getSupabaseMe);
router.post("/signup", signupLimiter, signupWithSupabase);
router.post("/login", loginLimiter, loginWithSupabase);
router.post("/logout", logoutFromSupabase);

// All remaining endpoints require a verified Supabase Auth JWT.
router.use(supabaseAuth);

router.post("/profile", updateSupabaseProfile);

router.get("/account/export", accountExportLimiter, exportSupabaseAccountData);
router.delete("/account", accountDeletionLimiter, deleteSupabaseAccount);

router.get("/data", getSupabaseData);
router.post("/data", saveSupabaseData);
router.delete("/data", userDataDeletionLimiter, deleteSupabaseData);

router.post("/challenge/start", challengeStartLimiter, startSupabaseChallengeController);
router.post("/challenge", challengeLimiter, submitSupabaseChallengeController);
router.get("/challenge/status", getSupabaseChallengeStatusController);
router.delete("/challenge/history", challengeHistoryDeletionLimiter, deleteSupabaseChallengeHistoryController);
router.get("/leaderboard", getSupabaseLeaderboardController);

router.use("/notifications", notificationLimiter);
router.get("/notifications", getSupabaseNotifications);
router.get("/notifications/unread-count", getSupabaseUnreadCount);
router.patch("/notifications/read-all", markAllSupabaseNotificationsRead);
router.get("/notifications/preferences", getSupabaseNotificationPreferences);
router.put("/notifications/preferences", updateSupabaseNotificationPreferences);
router.patch("/notifications/:id/read", markSupabaseNotificationRead);
router.patch("/notifications/:id/important", setSupabaseNotificationImportant);
router.delete("/notifications", clearSupabaseNotifications);
router.delete("/notifications/:id", deleteSupabaseNotification);

router.get("/privacy/consent", getSupabasePrivacyConsent);
router.put("/privacy/consent", acceptSupabasePrivacyConsent);

router.post("/pdf-text", pdfLimiter, extractPdfText);
router.get("/ai/approval-status", getAIApprovalStatus);
router.post("/ai/test-connection", aiLimiter, testAIProviderConnection);
router.post("/ai", aiLimiter, generateAIResponse);

export default router;
