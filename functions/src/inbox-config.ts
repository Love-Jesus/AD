import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { writeOpsEvent } from "./ops-events";

try {
  admin.initializeApp();
} catch {
  // Already initialized
}

const db = getFirestore();

type TeamInboxRoutingMode = "manual" | "default_owner" | "round_robin";

type TeamInboxInput = {
  id?: string;
  name?: string;
  channelType?: "email" | "chat";
  mailboxId?: string;
  mailboxAddress?: string;
  mailboxDisplayName?: string;
  routingMode?: TeamInboxRoutingMode;
  defaultAssigneeUserId?: string;
};

type TeamInboxStored = TeamInboxInput & {
  id: string;
  name: string;
  channelType: "email" | "chat";
  status?: "active" | "invalid";
  invalidReason?: string;
};

type MailboxDoc = {
  teamId: string;
  type?: "shared" | "personal" | "unknown";
  mailboxAddress?: string;
  displayName?: string;
};

const normalizeText = (value: unknown): string => String(value || "").trim();
const isSharedMailbox = (mailbox?: MailboxDoc | null): boolean => mailbox?.type === "shared";
const normalizeRoutingMode = (value: unknown): TeamInboxRoutingMode => {
  if (value === "default_owner" || value === "round_robin" || value === "manual") return value;
  return "manual";
};

const isActiveTeamMembership = (status?: string): boolean => {
  if (!status) return true;
  return status !== "removed" && status !== "invited";
};

const assertTeamAdmin = async (uid: string, teamId: string): Promise<void> => {
  const [memberSnap, teamSnap] = await Promise.all([
    db.collection("teamMembers").doc(uid).get(),
    db.collection("teams").doc(teamId).get()
  ]);

  const teamData = (teamSnap.data() || {}) as { ownerId?: string };
  if (teamData.ownerId && teamData.ownerId === uid) return;

  if (!memberSnap.exists) {
    throw new HttpsError("permission-denied", "Admin access required");
  }
  const memberData = (memberSnap.data() || {}) as {
    teamId?: string;
    role?: string;
    status?: string;
    teamOwnerId?: string;
  };

  if (memberData.teamId !== teamId || !isActiveTeamMembership(memberData.status)) {
    throw new HttpsError("permission-denied", "Admin access required");
  }
  if (memberData.role === "admin" || memberData.teamOwnerId === uid) return;

  throw new HttpsError("permission-denied", "Admin access required");
};

const sanitizeActiveTeamInboxes = (
  teamId: string,
  inputInboxes: TeamInboxInput[],
  mailboxById: Map<string, MailboxDoc>
): TeamInboxStored[] => {
  const seenIds = new Set<string>();

  return inputInboxes.map((raw, index) => {
    const id = normalizeText(raw.id);
    const name = normalizeText(raw.name);
    const channelType = raw.channelType === "chat" ? "chat" : "email";
    const routingMode = normalizeRoutingMode(raw.routingMode);
    const defaultAssigneeUserId = normalizeText(raw.defaultAssigneeUserId);

    if (!id) {
      throw new HttpsError("invalid-argument", `Team inbox at position ${index + 1} is missing id.`);
    }
    if (!name) {
      throw new HttpsError("invalid-argument", `Team inbox ${id} is missing name.`);
    }
    if (seenIds.has(id)) {
      throw new HttpsError("invalid-argument", `Duplicate Team Inbox id detected: ${id}`);
    }
    seenIds.add(id);

    if (channelType !== "email") {
      return {
        id,
        name,
        channelType,
        routingMode,
        defaultAssigneeUserId: defaultAssigneeUserId || "",
        status: "active"
      };
    }

    const mailboxId = normalizeText(raw.mailboxId);
    if (!mailboxId) {
      throw new HttpsError("invalid-argument", `Team inbox ${name} must include mailboxId.`);
    }

    const mailbox = mailboxById.get(mailboxId);
    if (!mailbox) {
      throw new HttpsError("not-found", `Mailbox not found for Team inbox ${name}.`);
    }
    if (mailbox.teamId !== teamId) {
      throw new HttpsError("failed-precondition", `Mailbox ${mailboxId} does not belong to this workspace.`);
    }
    if (mailbox.type === "personal") {
      throw new HttpsError(
        "failed-precondition",
        "Personal mailboxes cannot be used for Team Inbox routing. Choose a shared/team mailbox."
      );
    }

    return {
      id,
      name,
      channelType: "email",
      mailboxId,
      mailboxAddress: normalizeText(mailbox.mailboxAddress),
      mailboxDisplayName: normalizeText(mailbox.displayName || mailbox.mailboxAddress),
      routingMode,
      defaultAssigneeUserId: defaultAssigneeUserId || "",
      status: "active"
    };
  });
};

export const updateTeamInboxConfiguration = onCall(
  { enforceAppCheck: true, cors: true, region: "us-central1" },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const { teamId, teamInboxes, defaultMailboxId } = (request.data || {}) as {
      teamId?: string;
      teamInboxes?: TeamInboxInput[];
      defaultMailboxId?: string | null;
    };

    const normalizedTeamId = normalizeText(teamId);
    if (!normalizedTeamId) {
      throw new HttpsError("invalid-argument", "teamId is required");
    }
    if (!Array.isArray(teamInboxes)) {
      throw new HttpsError("invalid-argument", "teamInboxes array is required");
    }

    await assertTeamAdmin(request.auth.uid, normalizedTeamId);

    const [teamSnap, mailboxSnap] = await Promise.all([
      db.collection("teams").doc(normalizedTeamId).get(),
      db.collection("mailboxes").where("teamId", "==", normalizedTeamId).get()
    ]);

    if (!teamSnap.exists) {
      throw new HttpsError("not-found", "Team not found");
    }

    const mailboxById = new Map<string, MailboxDoc>();
    for (const docSnap of mailboxSnap.docs) {
      mailboxById.set(docSnap.id, docSnap.data() as MailboxDoc);
    }

    const nextActiveInboxes = sanitizeActiveTeamInboxes(normalizedTeamId, teamInboxes, mailboxById);

    const currentTeamData = (teamSnap.data() || {}) as {
      teamInboxes?: TeamInboxStored[];
      defaultMailboxId?: string | null;
    };
    const existingInvalidInboxes = Array.isArray(currentTeamData.teamInboxes)
      ? currentTeamData.teamInboxes.filter((inbox) => inbox?.status === "invalid" && inbox?.id)
      : [];

    const nextActiveIds = new Set(nextActiveInboxes.map((inbox) => inbox.id));
    const preservedInvalidInboxes = existingInvalidInboxes.filter((inbox) => !nextActiveIds.has(String(inbox.id)));

    let nextDefaultMailboxId: string | null | undefined = undefined;
    if (defaultMailboxId !== undefined) {
      const normalizedDefault = normalizeText(defaultMailboxId);
      if (!normalizedDefault) {
        nextDefaultMailboxId = null;
      } else {
        const mailbox = mailboxById.get(normalizedDefault);
        if (!mailbox) {
          throw new HttpsError("not-found", "Default mailbox does not exist for this workspace");
        }
        if (!isSharedMailbox(mailbox)) {
          throw new HttpsError(
            "failed-precondition",
            "Default mailbox must be a Team Inbox mailbox (shared). Personal mailboxes cannot be workspace default."
          );
        }
        nextDefaultMailboxId = normalizedDefault;
      }
    }

    const mergedInboxes = [...nextActiveInboxes, ...preservedInvalidInboxes];
    const currentDefaultMailboxId = normalizeText(currentTeamData.defaultMailboxId) || null;
    const currentDefaultMailbox = currentDefaultMailboxId ? mailboxById.get(currentDefaultMailboxId) : null;
    const currentDefaultIsUsable = Boolean(currentDefaultMailboxId && currentDefaultMailbox && isSharedMailbox(currentDefaultMailbox));
    const effectiveDefaultMailboxId = nextDefaultMailboxId !== undefined
      ? nextDefaultMailboxId
      : currentDefaultIsUsable
      ? currentDefaultMailboxId
      : null;
    const updatePayload: Record<string, unknown> = {
      teamInboxes: mergedInboxes,
      updatedAt: FieldValue.serverTimestamp()
    };
    if (nextDefaultMailboxId !== undefined || effectiveDefaultMailboxId !== currentDefaultMailboxId) {
      updatePayload.defaultMailboxId = effectiveDefaultMailboxId;
    }

    await db.collection("teams").doc(normalizedTeamId).set(updatePayload, { merge: true });

    await writeOpsEvent({
      teamId: normalizedTeamId,
      type: "inbox.config_updated",
      severity: "info",
      source: "inbox-config",
      actorUserId: request.auth.uid,
      message: "Team inbox configuration updated",
      metadata: {
        activeTeamInboxCount: nextActiveInboxes.length,
        preservedInvalidInboxCount: preservedInvalidInboxes.length,
        defaultMailboxId: effectiveDefaultMailboxId
      }
    });

    return {
      success: true,
      teamInboxes: mergedInboxes,
      defaultMailboxId: effectiveDefaultMailboxId
    };
  }
);
