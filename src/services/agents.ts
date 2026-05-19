import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  updateDoc,
  deleteDoc,
  writeBatch,
  Timestamp,
  DocumentSnapshot
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { AgentConfig, defaultAgentConfig } from "@/types/agent";
import { getPrimaryTeamId } from "@/services/getUserTeams";

const agentsCollection = () => collection(db, "agents");
const DEFAULT_AGENT_NAME = (defaultAgentConfig.agent_name || "Assistant").trim();

const normalizeAgentName = (agentName: unknown, labelName: unknown): string => {
  const pick = (value: unknown): string =>
    typeof value === "string" ? value.trim() : "";
  return pick(agentName) || pick(labelName) || DEFAULT_AGENT_NAME;
};

const normalizeAvatarUrl = (data: Record<string, any>): string => {
  const candidates = [data.avatarUrl, data.agent_avatar_url, data.agentAvatarUrl];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
};

const toDate = (value: any): Date | undefined => {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
  return undefined;
};

const convertToAgent = (snap: DocumentSnapshot): AgentConfig => {
  const data = snap.data() || {};
  const canonicalName = normalizeAgentName(data.agent_name, data.name);
  const systemPromptTemplate =
    typeof data.system_prompt_template === "string" && data.system_prompt_template.trim().length > 0
      ? data.system_prompt_template
      : defaultAgentConfig.system_prompt_template;
  return {
    id: snap.id,
    teamId: data.teamId,
    name: canonicalName,
    avatarUrl: normalizeAvatarUrl(data),
    agent_name: canonicalName,
    agent_personality: data.agent_personality || "",
    company_name: data.company_name || "",
    company_description: data.company_description || "",
    booking_buffer_hours: data.booking_buffer_hours ?? 24,
    calendar_provider: data.calendar_provider || defaultAgentConfig.calendar_provider,
    business_hours_start: data.business_hours_start ?? 9,
    business_hours_end: data.business_hours_end ?? 17,
    meeting_duration_minutes: data.meeting_duration_minutes ?? 30,
    system_prompt_template: systemPromptTemplate,
    system_prompt_version: data.system_prompt_version ?? 0,
    system_prompt_enabled: data.system_prompt_enabled !== false,
    handoff_settings: data.handoff_settings,
    knowledgeStatus: data.knowledgeStatus,
    knowledgeSources: data.knowledgeSources,
    lastPreviewAt: toDate(data.lastPreviewAt) || data.lastPreviewAt || null,
    isDefault: Boolean(data.isDefault),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt)
  };
};

export const getAgents = async (teamId?: string): Promise<AgentConfig[]> => {
  const resolvedTeamId = teamId || (await getPrimaryTeamId());
  const q = query(
    agentsCollection(),
    where("teamId", "==", resolvedTeamId)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map(convertToAgent)
    .sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
};

export const getAgentById = async (agentId: string): Promise<AgentConfig | null> => {
  const snap = await getDoc(doc(db, "agents", agentId));
  if (!snap.exists()) return null;
  return convertToAgent(snap);
};

export const createAgent = async (agent: AgentConfig): Promise<string> => {
  const canonicalName = normalizeAgentName(agent.agent_name, agent.name);
  const payload = {
    ...agent,
    name: canonicalName,
    agent_name: canonicalName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  delete (payload as { id?: string }).id;
  const ref = await addDoc(agentsCollection(), payload);
  return ref.id;
};

export const updateAgent = async (agent: AgentConfig): Promise<void> => {
  if (!agent.id) {
    throw new Error("Agent ID is required for updates.");
  }
  const canonicalName = normalizeAgentName(agent.agent_name, agent.name);
  const payload = {
    ...agent,
    name: canonicalName,
    agent_name: canonicalName,
    updatedAt: serverTimestamp()
  };
  delete (payload as { id?: string }).id;
  await updateDoc(doc(db, "agents", agent.id), payload);
};

export const deleteAgent = async (agentId: string): Promise<void> => {
  await deleteDoc(doc(db, "agents", agentId));
};

export const setDefaultAgent = async (teamId: string, agentId: string): Promise<void> => {
  const agents = await getAgents(teamId);
  const batch = writeBatch(db);

  agents.forEach((agent) => {
    if (!agent.id) return;
    batch.update(doc(db, "agents", agent.id), {
      isDefault: agent.id === agentId
    });
  });

  batch.update(doc(db, "teams", teamId), {
    defaultAgentId: agentId,
    updatedAt: serverTimestamp()
  });

  await batch.commit();
};

export const ensureDefaultAgent = async (teamId: string): Promise<{
  agents: AgentConfig[];
  defaultAgentId: string | null;
}> => {
  const agents = await getAgents(teamId);
  const existingDefault = agents.find((agent) => agent.isDefault);
  if (agents.length > 0) {
    return {
      agents,
      defaultAgentId: existingDefault?.id || agents[0]?.id || null
    };
  }

  const teamSnap = await getDoc(doc(db, "teams", teamId));
  const teamData = teamSnap.data() || {};
  const canonicalName = normalizeAgentName(teamData.agent_name, teamData.name);

  const agentPayload: AgentConfig = {
    teamId,
    name: canonicalName,
    agent_name: canonicalName,
    agent_personality: teamData.agent_personality || defaultAgentConfig.agent_personality,
    company_name: teamData.company_name || defaultAgentConfig.company_name,
    company_description: teamData.company_description || defaultAgentConfig.company_description,
    booking_buffer_hours: teamData.booking_buffer_hours ?? defaultAgentConfig.booking_buffer_hours,
    business_hours_start: teamData.business_hours_start ?? defaultAgentConfig.business_hours_start,
    business_hours_end: teamData.business_hours_end ?? defaultAgentConfig.business_hours_end,
    meeting_duration_minutes:
      teamData.meeting_duration_minutes ?? defaultAgentConfig.meeting_duration_minutes,
    system_prompt_template: teamData.system_prompt_template || defaultAgentConfig.system_prompt_template,
    system_prompt_version: teamData.system_prompt_version ?? defaultAgentConfig.system_prompt_version,
    system_prompt_enabled:
      teamData.system_prompt_enabled !== undefined
        ? teamData.system_prompt_enabled
        : defaultAgentConfig.system_prompt_enabled,
    handoff_settings: teamData.handoff_settings || defaultAgentConfig.handoff_settings,
    knowledgeStatus: defaultAgentConfig.knowledgeStatus,
    knowledgeSources: defaultAgentConfig.knowledgeSources,
    lastPreviewAt: defaultAgentConfig.lastPreviewAt,
    isDefault: true
  };

  const newId = await createAgent(agentPayload);
  await updateDoc(doc(db, "teams", teamId), {
    defaultAgentId: newId
  });

  const newAgent: AgentConfig = {
    ...agentPayload,
    id: newId
  };

  return {
    agents: [newAgent],
    defaultAgentId: newId
  };
};
