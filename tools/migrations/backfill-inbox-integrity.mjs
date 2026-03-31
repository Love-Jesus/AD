#!/usr/bin/env node

import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

if (!getApps().length) {
  initializeApp();
}

const db = getFirestore();

const DRY_RUN = process.argv.includes("--dry-run");

const normalize = (value) => String(value || "").trim();

const run = async () => {
  const teamsSnap = await db.collection("teams").get();
  let scannedTeams = 0;
  let changedTeams = 0;
  let invalidInboxes = 0;

  for (const teamDoc of teamsSnap.docs) {
    scannedTeams += 1;
    const teamId = teamDoc.id;
    const teamData = teamDoc.data() || {};
    const currentInboxes = Array.isArray(teamData.teamInboxes) ? teamData.teamInboxes : [];
    if (currentInboxes.length === 0) continue;

    const mailboxesSnap = await db.collection("mailboxes").where("teamId", "==", teamId).get();
    const mailboxById = new Map(mailboxesSnap.docs.map((snap) => [snap.id, snap.data() || {}]));

    let hasChange = false;
    const nextInboxes = currentInboxes.map((inbox) => {
      const id = normalize(inbox?.id);
      const mailboxId = normalize(inbox?.mailboxId);
      const channelType = inbox?.channelType === "chat" ? "chat" : "email";
      const mailbox = mailboxById.get(mailboxId);

      let invalidReason = "";
      if (!id) {
        invalidReason = "missing_id";
      } else if (channelType === "email" && !mailboxId) {
        invalidReason = "missing_mailbox_id";
      } else if (channelType === "email" && !mailbox) {
        invalidReason = "missing_mailbox";
      } else if (channelType === "email" && mailbox?.type === "personal") {
        invalidReason = "personal_mailbox_not_routable";
      }

      if (invalidReason) {
        invalidInboxes += 1;
        if (inbox?.status !== "invalid" || inbox?.invalidReason !== invalidReason) {
          hasChange = true;
        }
        return {
          ...inbox,
          status: "invalid",
          invalidReason
        };
      }

      if (inbox?.status !== "active" || inbox?.invalidReason) {
        hasChange = true;
      }
      const normalizedInbox = { ...(inbox || {}), status: "active" };
      delete normalizedInbox.invalidReason;
      return normalizedInbox;
    });

    if (!hasChange) continue;

    changedTeams += 1;
    const disabled = nextInboxes.filter((inbox) => inbox.status === "invalid");
    const backupPayload = disabled.map((inbox) => ({
      ...inbox,
      detectedAt: Date.now()
    }));

    if (!DRY_RUN) {
      await teamDoc.ref.set(
        {
          teamInboxes: nextInboxes,
          legacyInvalidTeamInboxesBackup: backupPayload,
          inboxMigration: {
            version: 1,
            status: "completed",
            lastRanAt: FieldValue.serverTimestamp(),
            invalidCount: disabled.length
          },
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );

      if (disabled.length > 0) {
        await db.collection("teams").doc(teamId).collection("ops_events").add({
          teamId,
          type: "inbox.migration_invalid_config",
          severity: "warn",
          source: "backfill-inbox-integrity",
          message: `Disabled ${disabled.length} invalid Team Inbox mapping(s).`,
          metadata: {
            invalidInboxIds: disabled.map((inbox) => inbox.id),
            dryRun: false
          },
          createdAt: FieldValue.serverTimestamp()
        });
      }
    }

    console.log(
      `[${DRY_RUN ? "DRY-RUN" : "APPLIED"}] team=${teamId} changed=${hasChange} invalid=${disabled.length}`
    );
  }

  console.log(
    JSON.stringify(
      {
        dryRun: DRY_RUN,
        scannedTeams,
        changedTeams,
        invalidInboxes
      },
      null,
      2
    )
  );
};

run().catch((error) => {
  console.error("Migration failed:", error);
  process.exitCode = 1;
});
