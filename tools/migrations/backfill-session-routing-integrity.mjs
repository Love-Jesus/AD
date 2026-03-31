#!/usr/bin/env node

import fs from "node:fs/promises";

const loadModule = async (primary, fallback) => {
  try {
    return await import(primary);
  } catch (primaryError) {
    if (!fallback) throw primaryError;
    return import(fallback);
  }
};

const appModule = await loadModule(
  "firebase-admin/app",
  "../../functions/node_modules/firebase-admin/lib/app/index.js"
);
const databaseModule = await loadModule(
  "firebase-admin/database",
  "../../functions/node_modules/firebase-admin/lib/database/index.js"
);
const firestoreModule = await loadModule(
  "firebase-admin/firestore",
  "../../functions/node_modules/firebase-admin/lib/firestore/index.js"
);

const { getApps, initializeApp } = appModule;
const { getDatabase } = databaseModule;
const { FieldValue, getFirestore } = firestoreModule;

const normalize = (value) => String(value || "").trim();
const hasFlag = (flag) => process.argv.includes(flag);
const getArg = (name) => {
  const index = process.argv.indexOf(name);
  if (index < 0) return "";
  return normalize(process.argv[index + 1]);
};

const DRY_RUN = hasFlag("--dry-run");
const FIX_MISMATCH = hasFlag("--fix-mismatch");

const deriveTeamIdFromWidgetId = (widgetId) => {
  const normalizedWidgetId = normalize(widgetId);
  const prefix = "primary_widget_";
  if (!normalizedWidgetId.startsWith(prefix)) return "";
  return normalize(normalizedWidgetId.slice(prefix.length));
};

const readProjectFromFirebaserc = async () => {
  try {
    const fileUrl = new URL("../../.firebaserc", import.meta.url);
    const raw = await fs.readFile(fileUrl, "utf8");
    const parsed = JSON.parse(raw);
    return normalize(parsed?.projects?.default);
  } catch {
    return "";
  }
};

const run = async () => {
  const projectFromArg = getArg("--project");
  const projectFromEnv =
    normalize(process.env.FIREBASE_PROJECT_ID) ||
    normalize(process.env.GOOGLE_CLOUD_PROJECT) ||
    normalize(process.env.GCLOUD_PROJECT);
  const projectFromFile = await readProjectFromFirebaserc();
  const projectId = projectFromArg || projectFromEnv || projectFromFile;

  const databaseUrlFromArg = getArg("--database-url");
  const databaseUrlFromEnv = normalize(process.env.FIREBASE_DATABASE_URL);
  const inferredDatabaseUrl = projectId
    ? `https://${projectId}-default-rtdb.firebaseio.com`
    : "";
  const databaseURL = databaseUrlFromArg || databaseUrlFromEnv || inferredDatabaseUrl;

  if (!databaseURL) {
    throw new Error(
      "Missing Realtime Database URL. Pass --database-url or set FIREBASE_DATABASE_URL."
    );
  }

  if (!getApps().length) {
    initializeApp({
      ...(projectId ? { projectId } : {}),
      databaseURL
    });
  }

  const firestore = getFirestore();
  const rtdb = getDatabase();

  const summary = {
    dryRun: DRY_RUN,
    fixMismatch: FIX_MISMATCH,
    projectId: projectId || null,
    databaseURL,
    scannedWidgets: 0,
    scannedSessions: 0,
    repairedSessionTeamId: 0,
    mismatchedSessionTeamId: 0,
    unresolvedSessions: 0,
    scannedConversations: 0,
    repairedConversationFields: 0,
    conversationTeamMismatches: 0,
    conversationWidgetMismatches: 0,
    unresolvedConversations: 0,
    ambiguousSessionIds: 0
  };

  const widgetTeamById = new Map();
  const sessionIndex = new Map();
  const ambiguousSessionIds = new Set();

  const widgetsSnap = await firestore.collection("widgets").get();
  for (const widgetDoc of widgetsSnap.docs) {
    const data = widgetDoc.data() || {};
    const teamId =
      normalize(data.teamId) ||
      normalize(data.base?.teamId) ||
      deriveTeamIdFromWidgetId(widgetDoc.id);
    if (teamId) {
      widgetTeamById.set(widgetDoc.id, teamId);
    }
  }

  const widgetSessionsSnap = await rtdb.ref("widget_sessions").get();
  const widgetSessions = widgetSessionsSnap.val() || {};

  for (const [widgetId, sessionsValue] of Object.entries(widgetSessions)) {
    summary.scannedWidgets += 1;
    const sessions = sessionsValue && typeof sessionsValue === "object" ? sessionsValue : {};
    const widgetTeamId = normalize(widgetTeamById.get(widgetId)) || deriveTeamIdFromWidgetId(widgetId);

    for (const [sessionId, rawSession] of Object.entries(sessions)) {
      summary.scannedSessions += 1;
      const session = rawSession && typeof rawSession === "object" ? rawSession : {};
      const existingTeamId = normalize(session.teamId);
      let resolvedTeamId = existingTeamId || widgetTeamId;
      let shouldRepair = false;

      if (!existingTeamId && resolvedTeamId) {
        shouldRepair = true;
      }

      if (existingTeamId && widgetTeamId && existingTeamId !== widgetTeamId) {
        summary.mismatchedSessionTeamId += 1;
        if (FIX_MISMATCH) {
          resolvedTeamId = widgetTeamId;
          shouldRepair = true;
        }
      }

      if (!resolvedTeamId) {
        summary.unresolvedSessions += 1;
        continue;
      }

      if (sessionIndex.has(sessionId)) {
        const current = sessionIndex.get(sessionId);
        if (current.widgetId !== widgetId || current.teamId !== resolvedTeamId) {
          ambiguousSessionIds.add(sessionId);
        }
      } else {
        sessionIndex.set(sessionId, { widgetId, teamId: resolvedTeamId });
      }

      if (!shouldRepair) continue;

      summary.repairedSessionTeamId += 1;
      if (!DRY_RUN) {
        await rtdb.ref(`widget_sessions/${widgetId}/${sessionId}`).update({
          teamId: resolvedTeamId
        });
      }
    }
  }

  summary.ambiguousSessionIds = ambiguousSessionIds.size;

  const teamsSnap = await firestore.collection("teams").get();
  for (const teamDoc of teamsSnap.docs) {
    const teamIdFromPath = teamDoc.id;
    const conversationsSnap = await teamDoc.ref.collection("conversations").get();

    for (const conversationDoc of conversationsSnap.docs) {
      summary.scannedConversations += 1;
      const data = conversationDoc.data() || {};
      const updates = {};

      const existingTeamId = normalize(data.teamId);
      const existingWidgetId = normalize(data.widgetId || data.lastWidgetId);
      const sessionId = normalize(data.sessionId || data.lastSessionId || conversationDoc.id);
      const lookup =
        sessionId && !ambiguousSessionIds.has(sessionId) ? sessionIndex.get(sessionId) : null;

      if (!existingTeamId) {
        updates.teamId = teamIdFromPath;
      } else if (existingTeamId !== teamIdFromPath) {
        summary.conversationTeamMismatches += 1;
        if (FIX_MISMATCH) {
          updates.teamId = teamIdFromPath;
        }
      }

      if (!existingWidgetId && lookup?.widgetId) {
        updates.widgetId = lookup.widgetId;
      } else if (existingWidgetId && lookup?.widgetId && existingWidgetId !== lookup.widgetId) {
        summary.conversationWidgetMismatches += 1;
        if (FIX_MISMATCH) {
          updates.widgetId = lookup.widgetId;
        }
      } else if (!existingWidgetId && !lookup?.widgetId) {
        summary.unresolvedConversations += 1;
      }

      if (Object.keys(updates).length === 0) continue;

      summary.repairedConversationFields += 1;
      if (!DRY_RUN) {
        await conversationDoc.ref.set(
          {
            ...updates,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
      }
    }
  }

  console.log(JSON.stringify(summary, null, 2));
};

run().catch((error) => {
  console.error("Backfill failed:", error);
  process.exitCode = 1;
});
