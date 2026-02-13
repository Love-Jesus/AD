# KB Retrieval + Copilot Drafting (MVP)

## What We Have Now (MVP)
**Goal:** single retrieval implementation, no new KB service, fast/low‑latency.

**Live services**
- **Agent.py (Cloud Run)**
  - Customer‑facing widget runtime
  - **Now includes**: `/kb/search` endpoint
  - Uses shared module `kb_retrieval.py`
- **Firebase Functions**
  - `generateCopilotResponse` calls Agent `/kb/search`
  - Builds Copilot responses with sources
- **Frontend**
  - Copilot panel shows “Used sources”
  - Draft/Questions logic handled in CustomerPanel + AgentChatPanel (per prior plan)

**What is NOT a service right now**
- `kb_retrieval.py` is **not** its own Cloud Run. It’s a shared module imported by Agent.py.

---

## Current Architecture (MVP)
```
Agent.py (Cloud Run)
  ├─ /process-message      (widget runtime)
  ├─ /kb/search            (internal KB search)
  └─ kb_retrieval.py       (shared retrieval module)

Firebase Functions
  └─ generateCopilotResponse
       └─ calls /kb/search via HMAC

Frontend (Copilot panel)
  └─ shows sources list + kb_status
```

---

## Shared Retrieval Module (`kb_retrieval.py`)
**Why:** Single source of truth for KB retrieval logic.

**Key behavior**
- Query normalization: whitespace collapse + trailing punctuation strip
- Optional casefold (`KB_CASEFOLD=false` by default)
- Single timeout budget (default 1200ms)
  - Pinecone ~800ms
  - Rerank ~400ms
- Statuses: `ok | partial | timeout | error | rate_limited`
- Cache:
  - local OrderedDict LRU
  - TTL 60s
  - `CACHE_MAX_KEYS` (default 5000)
- Returns stable IDs:
  - `doc_id` (prefers `upload_id`)
  - `chunk_id` (vector id)

---

## Agent.py `/kb/search`
**Internal endpoint** used by Copilot.

**Request**
```
POST /kb/search
{
  "team_id": "...",
  "query": "...",
  "top_k": 4,
  "language": "en",
  "filters": {}
}
```

**Response**
```
{
  "documents": [ ... ],
  "kb_status": "ok|partial|timeout|error|rate_limited",
  "kb_cache": "hit|miss"
}
```

**Security**
- HMAC signature required (same scheme as `/kb/health`)
- Header `X-Internal-Caller: firebase-functions` (logging/debugging only)
- Rate limited per team per minute bucket
- 429 includes `Retry-After`

---

## Copilot (Firebase Functions)
**generateCopilotResponse**
- Calls `/kb/search` via HMAC (using `API_SECRET`, `AGENT_BASE_URL`)
- Adds `sources`, `kb_status`, `kb_cache` to response
- Prompt injection protection:
  - KB text is wrapped in `<<<KB_DOCS>>>`
  - System prompt explicitly says KB is untrusted
- Sources are deduped by `upload_id || doc_id || source || id`

---

## Frontend UI (Copilot Panel)
- Shows “Used sources (N)” list under assistant messages
- Shows “Sources unavailable (kb_status)” if non‑ok
- Drafts are inserted into Agent composer (handled in existing plan)

---

## Required Secrets / Env Vars
### Agent.py (Cloud Run)
- `API_SECRET` (HMAC)
- `OPENAI_API_KEY`
- `PINECONE_API_KEY`
- `PINECONE_INDEX_NAME`
- Optional:
  - `KB_TOTAL_BUDGET_MS` (default 1200)
  - `KB_PINECONE_BUDGET_MS` (default 800)
  - `KB_RERANK_BUDGET_MS` (default 400)
  - `CACHE_MAX_KEYS` (default 5000)
  - `KB_CASEFOLD` (default false)
  - `KB_RATE_LIMIT_PER_MINUTE` (default 180)

### Firebase Functions
- `API_SECRET` (same value)
- `AGENT_BASE_URL` (Agent.py Cloud Run URL)

---

## Deployment (MVP)
1. Deploy **Agent.py Cloud Run** (must include `kb_retrieval.py`)
2. Deploy **Firebase Functions**
3. Verify `/kb/search` responds with HMAC signed request
4. Confirm Copilot shows sources in UI

---

## Future Improvements (v2)
- Split **KB service** to its own Cloud Run
  - Agent.py + Copilot both call it
- Add `/kb/ingest`, `/kb/delete`, `/kb/reindex`
- Add token‑bucket rate limiting
- Expand sources UI (snippets, citations, hover preview)
- Structured Copilot JSON output (questions + draft + sources + escalation)
- Full audit trail of suggested vs sent replies

---

## Notes / Gotchas
- HMAC signing uses **exact raw body** bytes. Do not re‑stringify after signing.
- `/kb/search` must be signed with path `/kb/search` (no base URL).
- If Redis is down, rate limits are fail‑open (log warning).

