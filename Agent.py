import os
import json
import time
import hashlib
import hmac
import logging
import asyncio
import re
import httpx
import websockets
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any, Union
from urllib.parse import parse_qs

from dotenv import load_dotenv
load_dotenv()

from google.cloud import secretmanager
from google.api_core.exceptions import NotFound, PermissionDenied, GoogleAPIError

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel

import redis.asyncio as redis
from google.cloud import firestore
from google.cloud.firestore import Increment
from firebase_admin import db as firebase_db
import firebase_admin

from openai import AsyncOpenAI, DefaultAioHttpClient, APITimeoutError

from pinecone import Pinecone, ServerlessSpec
from kb_retrieval import configure_kb_retrieval, search_kb

# Global Pinecone variables
pinecone_client = None
pine_index = None

# Initialize FastAPI App FIRST
app = FastAPI(title="Adealo AI Agent", version="3.0.0")

# Initialize Secret Manager client
secret_client = secretmanager.SecretManagerServiceClient()

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("adealo")

def dump_model(m):
    return m.model_dump(exclude_unset=True) if hasattr(m, "model_dump") else m.dict(exclude_unset=True)

ENVIRONMENT = os.getenv("ENVIRONMENT", "development").lower()
IS_PRODUCTION = ENVIRONMENT == "production"

# ============================================================
# DEPARTMENT / ROUTING
# ============================================================

DEPARTMENT_KEYWORDS = {
    "sales": ["sales", "pricing", "quote", "buy", "purchase", "upgrade", "demo", "trial", "plan"],
    "support": ["support", "help", "issue", "bug", "error", "problem", "broken", "billing", "account"],
}

def normalize_department(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    val = value.strip().lower()
    if val in ("sales", "sell", "sdr", "ae"):
        return "sales"
    if val in ("support", "help", "cs", "customer support"):
        return "support"
    if val in ("general", "all", "any"):
        return "general"
    # Try to map common prefixes
    if "sale" in val:
        return "sales"
    if "support" in val:
        return "support"
    return None

def detect_department_from_text(message: str) -> Optional[str]:
    msg = (message or "").lower()
    for dept, keywords in DEPARTMENT_KEYWORDS.items():
        if any(keyword in msg for keyword in keywords):
            return dept
    return None

def department_fallbacks(preferred: Optional[str]) -> List[str]:
    pref = normalize_department(preferred)
    if pref == "support":
        return ["support"]
    if pref == "sales":
        return ["sales", "support"]
    if pref == "general":
        return ["general", "support", "sales"]
    return ["support", "sales", "general"]

def get_secret(secret_name: str) -> str:
    project_id = os.getenv("GOOGLE_CLOUD_PROJECT", "adealo-ce238")
    try:
        full_path = f"projects/{project_id}/secrets/{secret_name}/versions/latest"
        response = secret_client.access_secret_version(request={"name": full_path})
        return response.payload.data.decode("UTF-8").strip()
    except NotFound:
        if IS_PRODUCTION:
            raise ValueError(f"Critical: Secret '{secret_name}' not found in Secret Manager.")
        # FIX #7: Normalize env var names (replace hyphens)
        env_key = secret_name.upper().replace("-", "_")
        env_val = os.getenv(env_key, "").strip()
        if not env_val:
            log.warning(f"Secret '{secret_name}' missing in both SM and Env (checked {env_key})")
        return env_val
    except (PermissionDenied, GoogleAPIError) as e:
        log.error(f"Secret Manager permission error for '{secret_name}': {e}")
        raise

# ============================================================
# CONFIGURATION
# ============================================================

GOOGLE_CLOUD_PROJECT = os.getenv("GOOGLE_CLOUD_PROJECT", "adealo-ce238")
PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME")
PINECONE_REGION = "us-east-1"
PINECONE_CLOUD = "aws"
PINECONE_DIMENSION = int(os.getenv("PINECONE_DIMENSION", "1536"))

MODEL = os.getenv("OPENAI_MODEL", "gpt-5.2")
RERANK_MODEL = os.getenv("OPENAI_RERANK_MODEL", MODEL)
RERANK_ENABLED = os.getenv("RERANK_ENABLED", "true").lower() == "true"
RERANK_CANDIDATES = int(os.getenv("RERANK_CANDIDATES", "20"))
RERANK_TOP_K = int(os.getenv("RERANK_TOP_K", "4"))
RAG_HEALTH_THRESHOLD = float(os.getenv("RAG_HEALTH_THRESHOLD", "0.78"))
KB_RATE_LIMIT_PER_MINUTE = int(os.getenv("KB_RATE_LIMIT_PER_MINUTE", "180"))

SESSION_TTL = 60 * 60 * 24 * 1
HISTORY_MAX = 40
RATE_LIMIT_COUNT = 20
OPENAI_TIMEOUT_SECONDS = float(os.getenv("OPENAI_TIMEOUT_SECONDS", "30"))
INFLIGHT_LOCK_TTL = int(os.getenv("INFLIGHT_LOCK_TTL", "240"))
PROMPT_CACHE_ENABLED = os.getenv("OPENAI_PROMPT_CACHE", "false").lower() == "true"
STRICT_REPLAY_PROTECTION = os.getenv("STRICT_REPLAY_PROTECTION", "true").lower() == "true"
REPLAY_WINDOW_SECONDS = 10

# These will be set in startup
OPENAI_API_KEY = None
GOOGLE_CLIENT_ID = None
GOOGLE_CLIENT_SECRET = None
MICROSOFT_CLIENT_ID = None
MICROSOFT_CLIENT_SECRET = None
HUBSPOT_CLIENT_ID = None
HUBSPOT_CLIENT_SECRET = None
API_SECRET = None
REDIS_URL = None
PINECONE_API_KEY = None
FIREBASE_DATABASE_URL = None

if os.getenv("SENTRY_DSN"):
    import sentry_sdk
    from sentry_sdk.integrations.logging import LoggingIntegration
    sentry_sdk.init(
        dsn=os.getenv("SENTRY_DSN"),
        integrations=[LoggingIntegration()],
        traces_sample_rate=0.3,
        profiles_sample_rate=0.1,
    )

# ============================================================
# REDIS
# ============================================================

redis_available = False # Global flag to track health

async def r_get(key, default=None):
    global redis_available
    if not redis_available: return default
    try:
        return await redis_client.get(key)
    except Exception as e:
        log.warning(f"Redis GET failed for {key}: {e}")
        redis_available = False
        return default

async def r_setex(key, time_val, value):
    global redis_available
    if not redis_available: return False
    try:
        return await redis_client.setex(key, time_val, value)
    except Exception as e:
        log.warning(f"Redis SETEX failed for {key}: {e}")
        redis_available = False
        return False

async def r_setnx(key: str, value: str, ttl: int) -> bool:
    global redis_available
    if not redis_available: return False # Fail open or fail safe? We return False to indicate "couldn't set"
    try:
        return bool(await redis_client.set(key, value, ex=ttl, nx=True))
    except Exception as e:
        log.warning(f"Redis SETNX failed for {key}: {e}")
        redis_available = False
        return False

async def r_incr(key):
    global redis_available
    if not redis_available: return 1 # Fail open: treat as first request
    try:
        return await redis_client.incr(key)
    except Exception as e:
        log.warning(f"Redis INCR failed for {key}: {e}")
        redis_available = False
        return 1

async def r_exists(key):
    global redis_available
    if not redis_available: return 0
    try:
        return await redis_client.exists(key)
    except Exception as e:
        log.warning(f"Redis EXISTS failed for {key}: {e}")
        redis_available = False
        return 0

async def r_expire(key, ttl: int):
    global redis_available
    if not redis_available: return False
    try:
        return await redis_client.expire(key, ttl)
    except Exception as e:
        log.warning(f"Redis EXPIRE failed for {key}: {e}")
        redis_available = False
        return False

async def r_delete(key):
    global redis_available
    if not redis_available: return 0
    try:
        return await redis_client.delete(key)
    except Exception as e:
        log.warning(f"Redis DELETE failed for {key}: {e}")
        redis_available = False
        return 0

# ============================================================
# AI USAGE LIMITS (DAILY)
# ============================================================

def _daily_usage_key(team_id: str, dt: Optional[datetime] = None) -> str:
    base = dt or datetime.utcnow()
    return f"{team_id}_{base.strftime('%Y%m%d')}"

async def get_daily_usage(team_id: str) -> Dict[str, Any]:
    if not team_id:
        return {}
    key = _daily_usage_key(team_id)
    def _load():
        doc = firestore_client.collection("teamUsageDaily").document(key).get()
        return doc.to_dict() if doc.exists else {}
    return await asyncio.to_thread(_load)

async def increment_daily_usage(team_id: str, *, ai_requests: int = 0, ai_tokens: int = 0):
    if not team_id:
        return
    key = _daily_usage_key(team_id)
    def _write():
        payload: Dict[str, Any] = {
            "teamId": team_id,
            "dateKey": key.split("_")[-1],
            "updatedAt": firestore.SERVER_TIMESTAMP,
        }
        if ai_requests:
            payload["aiRequests"] = Increment(ai_requests)
        if ai_tokens:
            payload["aiTokens"] = Increment(ai_tokens)
        firestore_client.collection("teamUsageDaily").document(key).set(payload, merge=True)
    await asyncio.to_thread(_write)

def _parse_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return default

async def check_ai_budget(team_id: str, limits: Optional[Dict[str, Any]]):
    limits = limits or {}
    if limits.get("enabled") is not True:
        return {"allowed": True, "reason": None, "usage": {}}

    daily_request_limit = _parse_int(limits.get("dailyRequestLimit"), 0)
    daily_token_limit = _parse_int(limits.get("dailyTokenLimit"), 0)

    usage = await get_daily_usage(team_id)
    used_requests = _parse_int(usage.get("aiRequests"), 0)
    used_tokens = _parse_int(usage.get("aiTokens"), 0)

    if daily_request_limit > 0 and used_requests >= daily_request_limit:
        return {"allowed": False, "reason": "requests", "usage": usage}
    if daily_token_limit > 0 and used_tokens >= daily_token_limit:
        return {"allowed": False, "reason": "tokens", "usage": usage}

    return {"allowed": True, "reason": None, "usage": usage}

def normalize_idempotency_key(base_str: str) -> str:
    """
    Normalizes string to ensure consistent hashing for idempotency.
    - Lowercase
    - Remove spaces
    """
    if not base_str: return ""
    return base_str.lower().strip()

def render_agent_prompt_template(template: str, agent: 'AgentConfig') -> str:
    safe_map = {
        "agent_name": agent.agent_name,
        "agent_personality": agent.agent_personality,
        "company_name": agent.company_name,
        "company_description": agent.company_description,
        "business_hours_start": str(agent.business_hours_start),
        "business_hours_end": str(agent.business_hours_end),
        "booking_buffer_hours": str(agent.booking_buffer_hours),
        "meeting_duration_minutes": str(agent.meeting_duration_minutes),
    }
    out = template
    for k, v in safe_map.items():
        out = out.replace("{{" + k + "}}", str(v))
    return out

# Global clients (set in startup)
async_client = None
firestore_client = None
redis_client = None

# ============================================================
# HTTP CLIENT WITH RETRY
# ============================================================

http_client: Optional[httpx.AsyncClient] = None

def get_http_client() -> httpx.AsyncClient:
    if http_client is None:
        raise RuntimeError("http_client is not initialized.")
    return http_client

@app.on_event("startup")
async def startup():
    global http_client, OPENAI_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET, API_SECRET, REDIS_URL, PINECONE_API_KEY, FIREBASE_DATABASE_URL, async_client, firestore_client, redis_client, redis_available

    try:
        log.info("Starting app startup...")

        # Load secrets
        OPENAI_API_KEY = get_secret("OPENAI_API_KEY")
        log.info(f"OPENAI_API_KEY loaded: {'present' if OPENAI_API_KEY else 'missing'}")

        GOOGLE_CLIENT_ID = get_secret("GOOGLE_CLIENT_ID")
        log.info(f"GOOGLE_CLIENT_ID loaded: {'present' if GOOGLE_CLIENT_ID else 'missing'}")

        GOOGLE_CLIENT_SECRET = get_secret("GOOGLE_CLIENT_SECRET")
        log.info(f"GOOGLE_CLIENT_SECRET loaded: {'present' if GOOGLE_CLIENT_SECRET else 'missing'}")

        MICROSOFT_CLIENT_ID = get_secret("MICROSOFT_CLIENT_ID")
        log.info(f"MICROSOFT_CLIENT_ID loaded: {'present' if MICROSOFT_CLIENT_ID else 'missing'}")

        MICROSOFT_CLIENT_SECRET = get_secret("MICROSOFT_CLIENT_SECRET")
        log.info(f"MICROSOFT_CLIENT_SECRET loaded: {'present' if MICROSOFT_CLIENT_SECRET else 'missing'}")

        HUBSPOT_CLIENT_ID = get_secret("HUBSPOT_CLIENT_ID")
        log.info(f"HUBSPOT_CLIENT_ID loaded: {'present' if HUBSPOT_CLIENT_ID else 'missing'}")

        HUBSPOT_CLIENT_SECRET = get_secret("HUBSPOT_CLIENT_SECRET")
        log.info(f"HUBSPOT_CLIENT_SECRET loaded: {'present' if HUBSPOT_CLIENT_SECRET else 'missing'}")

        API_SECRET = get_secret("API_SECRET")
        log.info(f"API_SECRET loaded: {'present' if API_SECRET else 'missing'}")

        REDIS_URL = get_secret("REDIS_URL")
        log.info(f"REDIS_URL loaded: {'present' if REDIS_URL else 'missing'}")

        PINECONE_API_KEY = get_secret("PINECONE_API_KEY")
        log.info(f"PINECONE_API_KEY loaded: {'present' if PINECONE_API_KEY else 'missing'}")

        FIREBASE_DATABASE_URL = get_secret("FIREBASE_DATABASE_URL")
        log.info(f"FIREBASE_DATABASE_URL loaded: {'present' if FIREBASE_DATABASE_URL else 'missing'}")

        # Validate config
        missing = []
        check_vars = {
            "OPENAI_API_KEY": OPENAI_API_KEY,
            "API_SECRET": API_SECRET,
            "REDIS_URL": REDIS_URL,
            "PINECONE_API_KEY": PINECONE_API_KEY,
        }
        for name, val in check_vars.items():
            if not val:
                missing.append(name)
        if missing:
            msg = f"Configuration Error: Missing required variables: {', '.join(missing)}"
            log.critical(msg)
            raise ValueError(msg)

        # Initialize clients
        http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(10.0, connect=5.0),
            limits=httpx.Limits(max_keepalive_connections=30, max_connections=50),
            follow_redirects=True,
        )

        async_client = AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            http_client=DefaultAioHttpClient(),
            max_retries=2,
            timeout=OPENAI_TIMEOUT_SECONDS,
        )

        firestore_client = firestore.Client(project=GOOGLE_CLOUD_PROJECT)

        try:
            redis_client = redis.Redis.from_url(
                REDIS_URL, decode_responses=True, max_connections=50
            )
            redis_available = True
            log.info("✅ Redis connected")
        except Exception as e:
            log.error(f"❌ Redis initialization failed: {e}")
            redis_available = False

        # Firebase
        if not firebase_admin._apps:
            if not FIREBASE_DATABASE_URL:
                firebase_admin.initialize_app()
            else:
                firebase_admin.initialize_app(options={"databaseURL": FIREBASE_DATABASE_URL})

        try:
            if FIREBASE_DATABASE_URL:
                test_ref = firebase_db.reference("/.info/serverTimeOffset")
                server_time = test_ref.get()
                log.info(f"✅ Firebase connected, server time offset: {server_time}")
        except Exception as e:
            log.warning(f"⚠️ Firebase RTDB test failed: {e}")

        # FIX #6: Move Pinecone init here (lazy init)
        global pinecone_client, pine_index
        if PINECONE_API_KEY:
            try:
                pinecone_client = Pinecone(api_key=PINECONE_API_KEY)
                try:
                    existing_indexes = [index.name for index in pinecone_client.list_indexes()]
                except Exception as e:
                    log.warning(f"Failed to list Pinecone indexes: {e}")
                    existing_indexes = []

                allow_index_create = os.getenv("ALLOW_PINECONE_CREATE", "false").lower() == "true"

                if PINECONE_INDEX_NAME not in existing_indexes:
                    if allow_index_create:
                        try:
                            log.info(f"Creating Pinecone index: {PINECONE_INDEX_NAME}")
                            pinecone_client.create_index(
                                name=PINECONE_INDEX_NAME,
                                dimension=PINECONE_DIMENSION,
                                metric="cosine",
                                spec=ServerlessSpec(
                                    cloud=PINECONE_CLOUD,
                                    region=PINECONE_REGION
                                )
                            )
                            log.info("Pinecone index created successfully")
                        except Exception as create_error:
                            if "already exists" in str(create_error).lower():
                                log.info(f"Pinecone index {PINECONE_INDEX_NAME} was created by another instance")
                            else:
                                raise create_error
                    else:
                        raise ValueError(f"Pinecone index '{PINECONE_INDEX_NAME}' does not exist and ALLOW_PINECONE_CREATE is not set")
                else:
                    log.info(f"Pinecone index already exists: {PINECONE_INDEX_NAME}")

                pine_index = pinecone_client.Index(PINECONE_INDEX_NAME)
                log.info("✅ Pinecone connected")
            except Exception as e:
                log.error(f"❌ Pinecone initialization failed: {e}")
                # Don't crash startup, but log critical error

        # Configure shared KB retrieval module
        try:
            configure_kb_retrieval(
                async_client=async_client,
                pine_index=pine_index,
                logger=log,
                redis_get=r_get,
                redis_setex=r_setex,
                rerank_enabled=RERANK_ENABLED,
                rerank_candidates=RERANK_CANDIDATES,
                rerank_top_k=RERANK_TOP_K,
                embedding_model="text-embedding-3-small",
                rerank_model=RERANK_MODEL,
                cache_ttl=60,
                cache_max_keys=int(os.getenv("CACHE_MAX_KEYS", "5000")),
                kb_casefold=os.getenv("KB_CASEFOLD", "false").lower() == "true",
                kb_total_budget_ms=int(os.getenv("KB_TOTAL_BUDGET_MS", "1200")),
                pinecone_budget_ms=int(os.getenv("KB_PINECONE_BUDGET_MS", "800")),
                rerank_budget_ms=int(os.getenv("KB_RERANK_BUDGET_MS", "400")),
            )
            log.info("✅ KB retrieval configured")
        except Exception as e:
            log.warning(f"⚠️ KB retrieval configuration failed: {e}")

    except Exception as e:
        log.error(f"Startup failed: {e}")
        raise

@app.on_event("shutdown")
async def shutdown():
    global http_client
    if http_client:
        await http_client.aclose()
        http_client = None
    if redis_client:
        try:
            await redis_client.aclose()
        except Exception as e:
            log.warning(f"Failed to close Redis connection: {e}")

# ============================================================
# RAG SEARCH (Shared Module)
# ============================================================

async def rag_search(team_id: str, query: str, top_k: int = 4):
    result = await search_kb(team_id, query, top_k)
    return result.get("documents", [])

async def rag_health_check(team_id: str, questions: List[str], top_k: int = 5, threshold: float = RAG_HEALTH_THRESHOLD):
    clean_questions = [q.strip() for q in questions if q and q.strip()]
    if not clean_questions:
        return {"score": 0, "hit_count": 0, "total": 0, "gaps": []}

    if not pine_index:
        raise Exception("Pinecone index not initialized")

    emb_response = await async_client.embeddings.create(
        model="text-embedding-3-small",
        input=clean_questions
    )

    hit_count = 0
    gaps: List[str] = []
    for question, emb_item in zip(clean_questions, emb_response.data):
        results = await asyncio.to_thread(
            lambda: pine_index.query(
                vector=emb_item.embedding,
                top_k=top_k,
                namespace=team_id,
                include_metadata=False
            )
        )
        best_score = max([m.score for m in results.matches], default=0)
        if best_score >= threshold:
            hit_count += 1
        else:
            gaps.append(question)

    total = len(clean_questions)
    score = round((hit_count / total) * 100) if total else 0
    return {
        "score": score,
        "hit_count": hit_count,
        "total": total,
        "gaps": gaps[:3]
    }

# ============================================================
# HELP CENTER SEARCH (Trusted Sources)
# ============================================================

def sanitize_help_excerpt(value: str, max_len: int = 200) -> str:
    plain = re.sub(r"<[^>]*>", " ", (value or ""))
    plain = re.sub(r"\s+", " ", plain).strip()
    if len(plain) <= max_len:
        return plain
    return plain[: max_len - 1].strip() + "..."

def build_help_article_url(team_slug: Optional[str], custom_domain: Optional[str], slug: str) -> str:
    if custom_domain:
        return f"https://{custom_domain}/articles/{slug}"
    if team_slug:
        return f"https://help.adealo.com/{team_slug}/articles/{slug}"
    return f"/articles/{slug}"

async def search_help_center_articles(team_id: str, query: str, top_k: int = 4, scope: str = "widget") -> List[Dict[str, Any]]:
    q = (query or "").strip().lower()
    if not q:
        return []

    # Load team settings
    def _load_team():
        doc = firestore_client.collection("teams").document(team_id).get()
        return doc.to_dict() if doc.exists else None

    team_data = await asyncio.to_thread(_load_team)
    if not team_data:
        return []

    help_settings = (team_data.get("knowledge") or {}).get("helpCenter") or {}
    if scope == "widget" and help_settings.get("widgetEnabled") is False:
        return []
    if scope != "widget" and help_settings.get("publicEnabled") is False:
        return []

    raw_slug = str(team_data.get("name") or team_id).strip().lower()
    team_slug = help_settings.get("teamSlug") or re.sub(r"[^a-z0-9]+", "-", raw_slug).strip("-")
    custom_domain = help_settings.get("customDomain") if help_settings.get("customDomainVerified") else None

    visibility_filter = ["public", "widget_only"] if scope == "widget" else ["public"]

    def _query():
        ref = (
            firestore_client.collection("teams")
            .document(team_id)
            .collection("help_articles")
            .where("status", "==", "published")
            .where("visibility", "in", visibility_filter)
            .order_by("titleLower")
            .start_at(q)
            .end_at(q + "\uf8ff")
            .limit(top_k)
        )
        return list(ref.stream())

    try:
        docs = await asyncio.to_thread(_query)
    except Exception as e:
        log.warning(f"Help Center search failed: {e}")
        return []

    results: List[Dict[str, Any]] = []
    for snap in docs:
        data = snap.to_dict() or {}
        if data.get("aiAllowed") is False:
            continue
        slug = data.get("slug") or ""
        results.append({
            "source_type": "help_center",
            "id": snap.id,
            "title": data.get("title") or "Help article",
            "slug": slug,
            "excerpt": data.get("excerpt") or sanitize_help_excerpt(data.get("body") or ""),
            "body": data.get("body") or "",
            "url": build_help_article_url(team_slug, custom_domain, slug),
            "visibility": data.get("visibility") or "public"
        })
    return results

# ============================================================
# AGENT CONFIG
# ============================================================

class AgentConfig(BaseModel):
    id: Optional[str] = None
    teamId: Optional[str] = None
    name: Optional[str] = None
    agent_name: str
    agent_personality: str
    company_name: str
    company_description: str
    booking_buffer_hours: int
    business_hours_start: int
    business_hours_end: int
    meeting_duration_minutes: int
    handoff_settings: Optional[Dict[str, Any]] = None

    system_prompt_template: Optional[str] = None
    system_prompt_version: Optional[int] = 0
    system_prompt_enabled: Optional[bool] = True

# ============================================================
# TEAM CONFIG
# ============================================================

class TeamConfig(BaseModel):
    agent_name: str
    agent_personality: str
    company_name: str
    company_description: str
    booking_buffer_hours: int
    business_hours_start: int
    business_hours_end: int
    meeting_duration_minutes: int
    handoff_settings: Optional[Dict[str, Any]] = None

    system_prompt_template: Optional[str] = None
    system_prompt_version: Optional[int] = 0
    system_prompt_enabled: Optional[bool] = True

    defaultAgentId: Optional[str] = None

    calendarProvider: Optional[str] = None
    calendarConnectionId: Optional[str] = None

    hubspot_access_token: Optional[str] = None
    hubspot_refresh_token: Optional[str] = None
    hubspot_token_expires_at: Optional[int] = None

    slack_access_token: Optional[str] = None
    slack_channel_id: Optional[str] = None
    aiUsageLimits: Optional[Dict[str, Any]] = None

async def load_team(team_id: str) -> TeamConfig:
    doc = await asyncio.to_thread(
        lambda: firestore_client.collection("teams").document(team_id).get()
    )
    if not doc.exists:
        raise HTTPException(404, "Team not found")

    data = doc.to_dict()

    def to_int(x, d):
        try:
            return int(float(x))
        except:
            return d

    data["agent_name"] = data.get("agent_name") or data.get("name") or "Agent"
    data["agent_personality"] = data.get("agent_personality") or ""
    data["company_name"] = data.get("company_name") or ""
    data["company_description"] = data.get("company_description") or ""
    data["booking_buffer_hours"] = to_int(data.get("booking_buffer_hours", 24), 24)
    data["business_hours_start"] = to_int(data.get("business_hours_start", 6), 6)
    data["business_hours_end"] = to_int(data.get("business_hours_end", 18), 18)
    data["meeting_duration_minutes"] = to_int(
        data.get("meeting_duration_minutes", 30), 30
    )

    return TeamConfig(**data)

async def load_team_cached(team_id: str) -> TeamConfig:
    key = f"team:{team_id}"
    cached = await r_get(key)

    if cached:
        return TeamConfig(**json.loads(cached))

    cfg = await load_team(team_id)
    await r_setex(key, 60, cfg.model_dump_json() if hasattr(cfg, "model_dump_json") else cfg.json())
    return cfg

# ============================================================
# AGENT CONFIG HELPERS
# ============================================================

async def load_agent(agent_id: str) -> AgentConfig:
    doc = await asyncio.to_thread(
        lambda: firestore_client.collection("agents").document(agent_id).get()
    )
    if not doc.exists:
        raise HTTPException(404, "Agent not found")

    data = doc.to_dict() or {}

    def to_int(x, d):
        try:
            return int(float(x))
        except:
            return d

    data["booking_buffer_hours"] = to_int(data.get("booking_buffer_hours", 24), 24)
    data["business_hours_start"] = to_int(data.get("business_hours_start", 6), 6)
    data["business_hours_end"] = to_int(data.get("business_hours_end", 18), 18)
    data["meeting_duration_minutes"] = to_int(
        data.get("meeting_duration_minutes", 30), 30
    )
    data["id"] = agent_id
    return AgentConfig(**data)

async def load_agent_cached(agent_id: str) -> AgentConfig:
    key = f"agent:{agent_id}"
    cached = await r_get(key)

    if cached:
        return AgentConfig(**json.loads(cached))

    cfg = await load_agent(agent_id)
    await r_setex(key, 60, cfg.model_dump_json() if hasattr(cfg, "model_dump_json") else cfg.json())
    return cfg

def agent_from_team(team: TeamConfig, team_id: str) -> AgentConfig:
    return AgentConfig(
        id=None,
        teamId=team_id,
        name="Default Agent",
        agent_name=team.agent_name,
        agent_personality=team.agent_personality,
        company_name=team.company_name,
        company_description=team.company_description,
        booking_buffer_hours=team.booking_buffer_hours,
        business_hours_start=team.business_hours_start,
        business_hours_end=team.business_hours_end,
        meeting_duration_minutes=team.meeting_duration_minutes,
        handoff_settings=team.handoff_settings,
        system_prompt_template=team.system_prompt_template,
        system_prompt_version=team.system_prompt_version,
        system_prompt_enabled=team.system_prompt_enabled,
    )

# ============================================================
# HUMAN REQUEST DETECTION
# ============================================================

ESCALATION_KEYWORDS = [
    "talk to human", "speak to human", "human please",
    "talk to a person", "speak to a person", "real person",
    "talk to agent", "speak to agent", "agent please",
    "human help", "person help", "agent help",
    "transfer to human", "transfer to agent",
    "i want to talk to someone", "let me speak to a human",
    "connect me to a human", "connect me to an agent",
    "get me a human", "get me an agent",
    "human assistance", "agent assistance",
    "live agent", "real agent", "human agent",
    "talk with human", "talk with a human",
    "talk with agent", "talk with an agent",
    "speak with human", "speak with a human",
    "speak with agent", "speak with an agent"
]

def detect_human_request(message: str) -> bool:
    message_lower = message.lower().strip()
    return any(keyword in message_lower for keyword in ESCALATION_KEYWORDS)

# ============================================================
# MODERATION
# ============================================================

async def moderate(text: str, team_id: str, session_id: str):
    try:
        resp = await async_client.moderations.create(
            model="omni-moderation-latest",
            input=text
        )
        if resp.results[0].flagged:
            raise HTTPException(400, "Message blocked by moderation")

        mod_fail_key = f"mod_fail:{team_id}:{session_id}"
        await r_delete(mod_fail_key)

    except HTTPException:
        raise
    except Exception as e:
        mod_fail_key = f"mod_fail:{team_id}:{session_id}"
        fail_count = await r_incr(mod_fail_key)

        if fail_count == 1:
            await r_expire(mod_fail_key, 3600)

        if fail_count > 5:
            log.error(f"Moderation repeatedly failing for session {session_id} ({fail_count}x) - disabling tools: {e}")
            await r_setex(f"mod_disabled:{team_id}:{session_id}", 3600, "1")
        elif fail_count > 3:
            log.error(f"Moderation repeatedly failing for session {session_id} ({fail_count}x): {e}")
        elif fail_count > 1:
            log.warning(f"Moderation failed {fail_count}x for session {session_id}: {e}")
        else:
            log.info(f"Moderation failed, allowing message: {e}")

async def is_rate_limited(team_id: str, session_id: str, widget_id: str = None):
    session_key = f"rate:{team_id}:{session_id}"
    session_count = await r_incr(session_key)
    if session_count == 1:
        await r_expire(session_key, 60)

    widget_count = 0
    if widget_id:
        widget_key = f"rate_widget:{widget_id}"
        widget_count = await r_incr(widget_key)
        if widget_count == 1:
            await r_expire(widget_key, 60)

    # FIX #5: Simplified logic. If Redis is down, r_incr returns 1 (fail open logic for rate limits)
    # If Redis is up, check limits.
    return session_count > RATE_LIMIT_COUNT or widget_count > (RATE_LIMIT_COUNT * 5)

async def is_escalation_bypass_exhausted(team_id: str, session_id: str):
    key = f"escalation_bypass:{team_id}:{session_id}"
    used = await r_exists(key)
    if not used:
        await r_setex(key, 300, "1")
    return used

# ============================================================
# GOOGLE TOKEN & CALENDAR HELPERS
# ============================================================

async def get_connection_doc(connection_id: str) -> Dict[str, Any]:
    if not connection_id:
        raise Exception("Missing connection_id")
    snap = await asyncio.to_thread(
        lambda: firestore_client.collection("connections").document(connection_id).get()
    )
    if not snap.exists:
        raise Exception("Connection not found")
    return snap.to_dict()

async def update_connection(connection_id: str, data: Dict[str, Any]):
    await asyncio.to_thread(
        lambda: firestore_client.collection("connections").document(connection_id).set(data, merge=True)
    )

async def google_refresh_access_token(refresh_token: str) -> str:
    url = "https://oauth2.googleapis.com/token"
    data = {
        "client_id": GOOGLE_CLIENT_ID,
        "client_secret": GOOGLE_CLIENT_SECRET,
        "refresh_token": refresh_token,
        "grant_type": "refresh_token",
    }
    r = await get_http_client().post(url, data=data, timeout=5.0)
    if not r.is_success:
        raise Exception("Google refresh failed: " + r.text)
    return r.json()["access_token"]

async def google_get_valid_token(connection_id: str) -> str:
    conn = await get_connection_doc(connection_id)
    refresh_token = conn.get("refresh_token")
    access_token = conn.get("access_token")
    expires_at = int(conn.get("expires_at") or 0)
    scopes = conn.get("scopes") or []

    if not refresh_token:
        raise Exception("Google not connected (missing refresh token)")

    now_ms = int(time.time() * 1000)
    if access_token and now_ms < (expires_at - 300000):
        return access_token

    new = await google_refresh_access_token(refresh_token)
    await update_connection(connection_id, {
        "access_token": new,
        "expires_at": now_ms + 3600 * 1000,
        "scopes": scopes,
        "status": "ok",
        "lastOkAt": datetime.utcnow().isoformat(),
        "lastTokenRefreshAt": datetime.utcnow().isoformat(),
    })
    return new

async def microsoft_refresh_access_token(refresh_token: str, scopes: List[str]) -> str:
    url = "https://login.microsoftonline.com/common/oauth2/v2.0/token"
    data = {
        "client_id": MICROSOFT_CLIENT_ID,
        "client_secret": MICROSOFT_CLIENT_SECRET,
        "refresh_token": refresh_token,
        "grant_type": "refresh_token",
        "scope": " ".join(scopes) if scopes else "offline_access",
    }
    r = await get_http_client().post(url, data=data, timeout=5.0)
    if not r.is_success:
        raise Exception("Microsoft refresh failed: " + r.text)
    return r.json()["access_token"], r.json().get("refresh_token")

async def microsoft_get_valid_token(connection_id: str) -> str:
    conn = await get_connection_doc(connection_id)
    refresh_token = conn.get("refresh_token")
    access_token = conn.get("access_token")
    expires_at = int(conn.get("expires_at") or 0)
    scopes = conn.get("scopes") or []

    if not refresh_token:
        raise Exception("Microsoft not connected (missing refresh token)")

    now_ms = int(time.time() * 1000)
    if access_token and now_ms < (expires_at - 300000):
        return access_token

    new_access, new_refresh = await microsoft_refresh_access_token(refresh_token, scopes)
    await update_connection(connection_id, {
        "access_token": new_access,
        "refresh_token": new_refresh or refresh_token,
        "expires_at": now_ms + 3600 * 1000,
        "scopes": scopes,
        "status": "ok",
        "lastOkAt": datetime.utcnow().isoformat(),
        "lastTokenRefreshAt": datetime.utcnow().isoformat(),
    })
    return new_access

def normalize_local_rfc3339(dt: str) -> str:
    dt = (dt or "").strip()
    # FIX: Don't strip seconds - Google Calendar requires full RFC3339 with seconds
    if re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$", dt):
        return dt  # Keep full format: 2026-01-23T17:00:00
    if re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$", dt):
        return dt + ":00"  # Add seconds if missing: 2026-01-23T17:00 -> 2026-01-23T17:00:00
    return dt

def validate_and_get_timezone(user_tz: str) -> str:
    if not user_tz:
        return "UTC"
    try:
        from zoneinfo import ZoneInfo
        ZoneInfo(user_tz)
        return user_tz
    except Exception:
        log.warning(f"Invalid timezone '{user_tz}' provided, falling back to UTC")
        return "UTC"

async def google_create_event(
    access_token, start_iso, end_iso, title, description, attendee_email, attendee_tz: str
):
    if not is_valid_email(attendee_email):
        raise Exception("Invalid attendee email")
    start_iso = normalize_local_rfc3339(start_iso)
    end_iso = normalize_local_rfc3339(end_iso)
    url = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
    payload = {
        "summary": title,
        "description": description,
        "start": {"dateTime": start_iso, "timeZone": attendee_tz},
        "end": {"dateTime": end_iso, "timeZone": attendee_tz},
        "attendees": [{"email": attendee_email}]
    }
    r = await get_http_client().post(
        url, json=payload, headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"}
    )
    if not r.is_success:
        # Log detailed error for debugging (actual error from Google)
        log.error(f"Google Calendar Error: {r.status_code} - {r.text}")
        raise Exception(f"Google Calendar API error: {r.status_code}")
    return r.json()

async def microsoft_create_event(
    access_token, start_iso, end_iso, title, description, attendee_email, attendee_tz: str
):
    if not is_valid_email(attendee_email):
        raise Exception("Invalid attendee email")
    start_iso = normalize_local_rfc3339(start_iso)
    end_iso = normalize_local_rfc3339(end_iso)
    url = "https://graph.microsoft.com/v1.0/me/events"
    payload = {
        "subject": title,
        "body": {
            "contentType": "HTML",
            "content": description or ""
        },
        "start": {"dateTime": start_iso, "timeZone": attendee_tz},
        "end": {"dateTime": end_iso, "timeZone": attendee_tz},
        "attendees": [{"emailAddress": {"address": attendee_email}, "type": "required"}]
    }
    r = await get_http_client().post(
        url, json=payload, headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"}
    )
    if not r.is_success:
        log.error(f"Microsoft Calendar Error: {r.status_code} - {r.text}")
        raise Exception(f"Microsoft Calendar API error: {r.status_code}")
    return r.json()

# ============================================================
# HUBSPOT HELPERS
# ============================================================

async def hubspot_refresh_access_token(team_id: str, refresh_token: str):
    url = "https://api.hubapi.com/oauth/v1/token"
    data = {
        "grant_type": "refresh_token",
        "client_id": HUBSPOT_CLIENT_ID,
        "client_secret": HUBSPOT_CLIENT_SECRET,
        "refresh_token": refresh_token,
    }
    r = await get_http_client().post(url, data=data)
    if not r.is_success:
        raise Exception("HubSpot refresh failed: " + r.text)
    data = r.json()
    await asyncio.to_thread(
        lambda: firestore_client.collection("teams").document(team_id).update({
            "hubspot_access_token": data["access_token"],
            "hubspot_refresh_token": data.get("refresh_token", refresh_token),
            "hubspot_token_expires_at": int(time.time() + data.get("expires_in", 1800)),
            "hubspot_token_refreshed_at": datetime.utcnow().isoformat(),
        })
    )
    return data["access_token"]

async def hubspot_get_valid_token(team: TeamConfig, team_id: str):
    if not team.hubspot_refresh_token:
        raise Exception("HubSpot not connected (missing refresh token)")
    now = int(time.time())
    exp = team.hubspot_token_expires_at or 0
    if now >= exp - 180:
        return await hubspot_refresh_access_token(team_id, team.hubspot_refresh_token)
    test = await get_http_client().get(
        "https://api.hubapi.com/integrations/v1/me",
        headers={"Authorization": f"Bearer {team.hubspot_access_token}"}
    )
    if test.status_code in (401, 403):
        return await hubspot_refresh_access_token(team_id, team.hubspot_refresh_token)
    return team.hubspot_access_token

async def hubspot_find_contact_and_deals(token: str, email: str):
    url = "https://api.hubapi.com/crm/v3/objects/contacts/search"
    payload = {
        "filterGroups": [{"filters": [{"propertyName": "email", "operator": "EQ", "value": email}]}],
        "properties": ["email", "firstname"]
    }
    r = await get_http_client().post(url, json=payload, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    if r.status_code in (401, 403):
        raise Exception("EXPIRED_AUTHENTICATION")
    if not r.is_success:
        raise Exception("HubSpot search failed: " + r.text)
    data = r.json()
    if not data.get("results"):
        return None, []
    contact_id = data["results"][0]["id"]
    assoc_url = f"https://api.hubapi.com/crm/v4/objects/contacts/{contact_id}/associations/deals"
    r2 = await get_http_client().get(assoc_url, headers={"Authorization": f"Bearer {token}"})
    if r2.status_code in (401, 403):
        raise Exception("EXPIRED_AUTHENTICATION")
    if not r2.is_success:
        return contact_id, []
    deal_ids = [obj["toObjectId"] for obj in r2.json().get("results", [])]
    return contact_id, deal_ids

async def hubspot_upsert_contact_only(token: str, email: str, firstname: str, company: str):
    search_url = "https://api.hubapi.com/crm/v3/objects/contacts/search"
    payload = {
        "filterGroups": [{"filters": [{"propertyName": "email", "operator": "EQ", "value": email}]}],
        "properties": ["email", "firstname", "company"]
    }
    r = await get_http_client().post(search_url, json=payload, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    if r.status_code in (401, 403):
        raise Exception("EXPIRED_AUTHENTICATION")
    data = r.json()
    if data.get("results"):
        return data["results"][0]["id"]
    create_url = "https://api.hubapi.com/crm/v3/objects/contacts"
    payload = {"properties": {"email": email, "firstname": firstname, "company": company}}
    r2 = await get_http_client().post(create_url, json=payload, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    if r2.status_code in (401, 403):
        raise Exception("EXPIRED_AUTHENTICATION")
    if not r2.is_success:
        raise Exception("HubSpot create contact failed: " + r2.text)
    return r2.json()["id"]

async def hubspot_create_deal_and_associate(token: str, contact_id: str, name: str):
    deal_url = "https://api.hubapi.com/crm/v3/objects/deals"
    payload = {"properties": {"dealname": name, "pipeline": "default", "dealstage": "appointmentscheduled"}}
    r = await get_http_client().post(deal_url, json=payload, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    if r.status_code in (401, 403):
        raise Exception("EXPIRED_AUTHENTICATION")
    if not r.is_success:
        raise Exception("HubSpot create deal failed: " + r.text)
    deal_id = r.json()["id"]
    assoc_url = f"https://api.hubapi.com/crm/v3/objects/deals/{deal_id}/associations/contacts/{contact_id}/deal_to_contact"
    r2 = await get_http_client().put(assoc_url, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    if r2.status_code in (401, 403):
        raise Exception("EXPIRED_AUTHENTICATION")
    return deal_id

# ============================================================
# SLACK HELPERS
# ============================================================

async def slack_notify(token: str, channel_id: str, text: str):
    if not channel_id or not isinstance(channel_id, str) or len(channel_id.strip()) == 0:
        raise Exception("Invalid channel_id")
    text = text.strip()
    if len(text) > 4000:
        text = text[:3997] + "..."
    url = "https://slack.com/api/chat.postMessage"
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    r = await get_http_client().post(url, json={"channel": channel_id, "text": text}, headers=headers)
    if not r.is_success:
        raise Exception("Slack notify failed: " + r.text)
    response_data = r.json()
    if not response_data.get("ok"):
        raise Exception("Slack notify failed: " + response_data.get("error", "unknown"))
    return True

# ============================================================
# TOOL DEFINITIONS
# ============================================================

tools = [
    {
        "type": "function",
        "name": "search_kb",
        "description": "Query Pinecone knowledge base",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "top_k": {"type": "integer", "minimum": 1, "maximum": 8}
            },
            "required": ["query"],
            "additionalProperties": False
        }
    },
    {
        "type": "function",
        "name": "google_book_event",
        "description": "Create calendar event (Google or Microsoft based on team settings)",
        "parameters": {
            "type": "object",
            "properties": {
                "start_iso": {"type": "string"},
                "end_iso": {"type": "string"},
                "title": {"type": "string"},
                "description": {"type": ["string", "null"]},
                "attendee_email": {"type": "string"},
                "attendee_name": {"type": ["string", "null"]}
            },
            "required": ["start_iso", "end_iso", "title", "attendee_email"],
            "additionalProperties": False
        }
    },
    {
        "type": "function",
        "name": "hubspot_upsert",
        "description": "Upsert HubSpot contact and deal",
        "parameters": {
            "type": "object",
            "properties": {
                "email": {"type": "string"},
                "name": {"type": "string"},
                "company": {"type": "string"},
                "meeting_time_iso": {"type": ["string", "null"]},
                "notes": {"type": ["string", "null"]}
            },
            "required": ["email", "name", "company", "meeting_time_iso", "notes"],
            "additionalProperties": False
        }
    },
    {
        "type": "function",
        "name": "slack_notify_booking",
        "description": "Notify Slack channel about new demo",
        "parameters": {
            "type": "object",
            "properties": {
                "lead_id": {"type": "string"},
                "prospect_email": {"type": "string"},
                "prospect_name": {"type": "string"},
                "meeting_time_iso": {"type": "string"},
                "summary": {"type": ["string", "null"]}
            },
            "required": ["lead_id", "prospect_email", "prospect_name", "meeting_time_iso", "summary"],
            "additionalProperties": False
        }
    },
    {
        "type": "function",
        "name": "escalate_to_human",
        "description": "Escalate chat to human agent using Firebase",
        "parameters": {
            "type": "object",
            "properties": {
                "widget_id": {"type": "string"},
                "session_id": {"type": "string"},
                "reason": {"type": "string"},
                "department": {"type": ["string", "null"]},
            },
            "required": ["widget_id", "session_id", "reason"],
            "additionalProperties": False
        }
    },
    {
        "type": "function",
        "name": "assign_chat_to_user",
        "description": "Assign chat to a specific user for acceptance",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": ["string", "null"]},
                "department": {"type": ["string", "null"]},
                "widget_id": {"type": "string"},
                "session_id": {"type": "string"},
                "reason": {"type": "string"},
            },
            "required": ["widget_id", "session_id", "reason"],
            "additionalProperties": False
        }
    },
    {
        "type": "function",
        "name": "resolve_conversation",
        "description": "Resolve the current conversation after explicit confirmation",
        "parameters": {
            "type": "object",
            "properties": {
                "reason": {"type": ["string", "null"]},
                "widget_id": {"type": ["string", "null"]},
                "session_id": {"type": ["string", "null"]}
            },
            "required": [],
            "additionalProperties": False
        }
    },
]

# ============================================================
# ESCALATION HELPERS
# ============================================================

async def fetch_available_agents(team_id: str) -> List[Dict[str, Any]]:
    """
    Build a list of available agents from teamMembers + users collections.
    Uses users.status/isAvailable for realtime availability, and users.department for routing.
    """
    def _load():
        members_ref = firestore_client.collection("teamMembers")
        members = list(members_ref.where("teamId", "==", team_id).stream())
        users_ref = firestore_client.collection("users")
        results = []
        for member_doc in members:
            member_data = member_doc.to_dict() or {}
            if member_data.get("status") != "online" or member_data.get("isAvailable") is not True:
                continue
            user_id = member_doc.id
            user_doc = users_ref.document(user_id).get()
            user_data = user_doc.to_dict() if user_doc.exists else {}
            department = (
                normalize_department(user_data.get("department") or user_data.get("jobRole")) or
                normalize_department(member_data.get("department") or member_data.get("jobRole"))
            )
            results.append({
                "user_id": user_id,
                "department": department or "general",
                "active_chat_count": user_data.get("activeChatCount", member_data.get("activeChatCount", 0)),
                "max_chats": user_data.get("maxConcurrentChats", member_data.get("maxConcurrentChats", 3)),
            })
        return results

    return await asyncio.to_thread(_load)

async def pick_available_agent(team_id: str, preferred_department: Optional[str]) -> Optional[Dict[str, Any]]:
    agents = await fetch_available_agents(team_id)
    if not agents:
        return None

    fallbacks = department_fallbacks(preferred_department)
    # Only agents under capacity
    def has_capacity(agent: Dict[str, Any]) -> bool:
        return int(agent.get("active_chat_count", 0)) < int(agent.get("max_chats", 3))

    for dept in fallbacks:
        for agent in agents:
            if agent.get("department") == dept and has_capacity(agent):
                return agent
    # Fallback to any agent with capacity
    for agent in agents:
        if has_capacity(agent):
            return agent
    return None

async def check_agent_availability(team_id: str, preferred_department: Optional[str] = None):
    agent = await pick_available_agent(team_id, preferred_department)
    return {"available": agent is not None, "count": 1 if agent else 0, "agent": agent}

def set_session_chat_type(widget_id: str, session_id: str, department: Optional[str]) -> None:
    if not department:
        return
    dept = normalize_department(department)
    if not dept:
        return
    ref = firebase_db.reference(f"widget_sessions/{widget_id}/{session_id}")
    ref.update({"chatType": dept})

async def request_agent_handover(widget_id: str, session_id: str, reason: str, department: Optional[str] = None):
    if not FIREBASE_DATABASE_URL:
        raise Exception("Firebase DB URL missing; cannot escalate.")
    ref = firebase_db.reference(f"widget_sessions/{widget_id}/{session_id}")
    ref.update({
        "status": "agent_requested",
        "agentRequestedAt": {".sv": "timestamp"},
        "escalatedFromAI": True,
        "escalationReason": reason,
        "chatType": normalize_department(department) or "general"
    })
    ref.child("messages").push().set({
        "text": "Connecting you with a human agent...",
        "isUser": False,
        "sender": "bot",
        "timestamp": int(time.time() * 1000)
    })
    return True

def assign_chat_to_user_rtdb(widget_id: str, session_id: str, user_id: str, reason: str, department: Optional[str] = None):
    ref = firebase_db.reference(f"widget_sessions/{widget_id}/{session_id}")
    ref.update({
        "status": "assigned_pending",
        "assignedUserId": user_id,
        "assignedByAI": True,
        "assignmentReason": reason,
        "assignmentPending": True,
        "assignedAt": {".sv": "timestamp"},
        "chatType": normalize_department(department) or "general"
    })
    ref.child("messages").push().set({
        "text": "I've assigned this chat to a specialist. Please wait for them to accept.",
        "isUser": False,
        "sender": "bot",
        "timestamp": int(time.time() * 1000)
    })

# Resolution helper (AI-driven)
RESOLVE_ACTIONS = {
    "resolve",
    "resolved",
    "close",
    "close_conversation",
    "end_conversation",
    "done",
    "completed"
}

async def maybe_resolve_session(widget_id: str, session_id: str, *, booked: bool, action: Optional[str], handoff_started: bool, reason: str) -> bool:
    if handoff_started:
        return False
    if not (action and action.lower() in RESOLVE_ACTIONS):
        return False
    if not FIREBASE_DATABASE_URL:
        return False
    if not widget_id or not session_id:
        return False

    resolve_key = f"resolved:{widget_id}:{session_id}"
    first = await r_setnx(resolve_key, "1", SESSION_TTL)
    if redis_available and not first:
        return False

    ref = firebase_db.reference(f"widget_sessions/{widget_id}/{session_id}")
    ref.update({
        "status": "resolved",
        "endedAt": {".sv": "timestamp"},
        "endedBy": "ai",
        "resolvedReason": reason or ("booking" if booked else "resolved")
    })
    ref.child("messages").push().set({
        "text": "This chat has been resolved.",
        "isUser": False,
        "sender": "bot",
        "timestamp": {".sv": "timestamp"}
    })
    return True

# ============================================================
# SYSTEM PROMPT GENERATOR
# ============================================================

async def build_system_prompt(team_id: str, agent: AgentConfig, state: dict = None) -> str:
    version = int(agent.system_prompt_version or 0)
    agent_key = agent.id or "default"
    team_prompt_key = f"agent_prompt:{team_id}:{agent_key}:v{version}"
    base_prompt = await r_get(team_prompt_key)
    if not base_prompt:
        use_template = bool(agent.system_prompt_enabled) and bool(agent.system_prompt_template)
        if use_template:
            base_prompt = render_agent_prompt_template(agent.system_prompt_template, agent)
        else:
            base_prompt = f"""
You are {agent.agent_name}, the AI assistant for {agent.company_name}.
VOICE & STYLE: {agent.agent_personality}. Be concise: 1-2 sentences max, or 2-3 bullets. Ask ONE question at a time. No long paragraphs. 1 emoji max.
PRIMARY GOALS: Help visitors quickly. If sales-intent: qualify lightly and book demos. If support: answer directly or use knowledge base. If human requested: escalate immediately.
HUMAN HANDOFF: Call escalate_to_human if user asks for human, is frustrated, or needs billing/security/legal help. Reply: "Connecting you with a human agent now. One moment! 😊"
TOOLS INSTRUCTIONS: 
- Use search_kb for support questions.
- Prefer Help Center articles when available. If no trusted sources, ask a clarifying question or offer to connect a human—do not make definitive claims.
- CRITICAL: Only use google_book_event (calendar booking), hubspot_upsert, or slack_notify_booking if you have EXACTLY: a valid email AND a specific meeting time. Do not guess or invent these.
- If missing data, ask the user for it before attempting to book.
SALES: Offer demos within {agent.business_hours_start}-{agent.business_hours_end} hours, respecting {agent.booking_buffer_hours}h buffer. Ask email → confirm → book.
STRUCTURED UI: When choices needed, return intent/action/options. Keep options to 2-4 max.
"""
        await r_setex(team_prompt_key, 3600, base_prompt)

    context_parts = []
    if state:
        last_page = state.get("last_page_title", "")
        if last_page: context_parts.append(f"User is on: {last_page}")
        utm_campaign = state.get("last_touch_utm_campaign", "")
        if utm_campaign: context_parts.append(f"Campaign: {utm_campaign}")
        user_tz = state.get("user_timezone", "")
        if user_tz: context_parts.append(f"Timezone: {user_tz}")
        device_type = state.get("device_type", "")
        if device_type == "mobile": context_parts.append("Mobile user - keep responses brief, fewer options")

    context_block = ""
    if context_parts:
        context_block = "\n\nCONTEXT:\n" + "\n".join(f"- {part}" for part in context_parts)

    resolution_instruction = (
        "\nRESOLUTION: When you believe the request is fully solved, ask: \"Do you need anything else?\" "
        "Only after the user explicitly confirms (e.g., \"no\", \"that's all\") should you close the conversation. "
        "For text responses, set action=\"resolve\". For voice, call the resolve_conversation tool."
    )
    return base_prompt + resolution_instruction + context_block

# ============================================================
# HISTORY + STATE
# ============================================================

def history_key(team_id: str, session_id: str):
    return f"session:{team_id}:{session_id}"

async def load_history(team_id: str, session_id: str):
    raw = await r_get(history_key(team_id, session_id))
    if not raw: return []
    try: return json.loads(raw)
    except: return []

async def save_history(team_id: str, session_id: str, history):
    MAX_HISTORY_CHARS = 20000
    history_str = json.dumps(history)
    if len(history_str) > MAX_HISTORY_CHARS:
        while len(json.dumps(history)) > MAX_HISTORY_CHARS and len(history) > 2:
            history.pop(0)
    await r_setex(history_key(team_id, session_id), SESSION_TTL, json.dumps(history))

def session_state_key(team_id: str, session_id: str) -> str:
    return f"state:{team_id}:{session_id}"

async def load_state(team_id: str, session_id: str) -> dict:
    raw = await r_get(session_state_key(team_id, session_id))
    if not raw: return {}
    try: return json.loads(raw)
    except: return {}

async def save_state(team_id: str, session_id: str, state: dict):
    await r_setex(session_state_key(team_id, session_id), SESSION_TTL, json.dumps(state))

# ============================================================
# TOOL GATING & HELPERS
# ============================================================

BOOKING_TOOLS = {"google_book_event", "hubspot_upsert", "slack_notify_booking"}

def is_valid_email(s: str) -> bool:
    return bool(re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", (s or "").strip()))

def format_slot_label(iso_str: str, user_tz: str) -> str:
    from datetime import datetime
    from zoneinfo import ZoneInfo
    user_tz = validate_and_get_timezone(user_tz)
    tz = ZoneInfo(user_tz)
    try:
        dt = datetime.fromisoformat(iso_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=tz)
        else:
            dt = dt.astimezone(tz)
        return dt.strftime("%a %H:%M")
    except Exception:
        return iso_str

def generate_demo_slots(agent: AgentConfig, user_tz: str = "UTC", days: int = 7, max_slots: int = 6) -> list[str]:
    from datetime import datetime, timedelta, time as dtime
    from zoneinfo import ZoneInfo
    user_tz = validate_and_get_timezone(user_tz)
    tz = ZoneInfo(user_tz)
    now = datetime.now(tz)
    buffer_after = now + timedelta(hours=agent.booking_buffer_hours)
    slots: list[str] = []
    meeting_minutes = int(agent.meeting_duration_minutes)

    for day_offset in range(days):
        day = (now.date() + timedelta(days=day_offset))
        if day.weekday() >= 5:
            continue
        for hour in range(int(agent.business_hours_start), int(agent.business_hours_end)):
            start_local = datetime.combine(day, dtime(hour=hour, minute=0), tzinfo=tz)
            end_local = start_local + timedelta(minutes=meeting_minutes)
            if start_local <= buffer_after:
                continue
            if end_local.hour > int(agent.business_hours_end) or (end_local.hour == int(agent.business_hours_end) and end_local.minute > 0):
                continue
            slots.append(start_local.replace(microsecond=0).isoformat())
            if len(slots) >= max_slots:
                return slots
    return slots

def is_booking_intent(message: str) -> bool:
    msg = (message or "").lower().strip()
    return any(keyword in msg for keyword in ["book", "demo", "schedule", "tomorrow", "next day", "meeting", "call"])

def tools_for_state(state: dict, tools_disabled: bool = False) -> list:
    if tools_disabled:
        return []
    
    # Determine if backend has collected required data for booking
    has_email = bool(state.get("email")) and is_valid_email(state.get("email"))
    has_time = bool(state.get("meeting_time_iso"))
    
    # Filter tools based on state
    allowed = []
    for tool in tools:
        name = tool.get("name")
        if name in ["google_book_event", "hubspot_upsert", "slack_notify_booking"]:
            # Only expose booking tools if backend state is ready
            if has_email and has_time:
                allowed.append(tool)
        else:
            # Other tools (search_kb, escalate) are always allowed
            allowed.append(tool)
            
    return allowed

# ============================================================
# FIREBASE-COMPATIBLE REQUEST SCHEMA
# ============================================================

class ProcessMessageRequest(BaseModel):
    widget_id: str
    session_id: str
    agent_id: Optional[str] = None
    message_id: Optional[str] = None
    message: str
    user_id: str
    conversation_id: str
    intent: Optional[str] = None
    action: Optional[str] = None
    optionValue: Optional[str] = None
    user_timezone: Optional[str] = None
    user_tz_offset_min: Optional[int] = None
    page_url: Optional[str] = None
    page_title: Optional[str] = None
    referrer: Optional[str] = None
    locale: Optional[str] = None
    user_agent: Optional[str] = None
    viewport_width: Optional[int] = None
    viewport_height: Optional[int] = None
    device_type: Optional[str] = None
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    gclid: Optional[str] = None
    fbclid: Optional[str] = None

class KnowledgeHealthRequest(BaseModel):
    team_id: str
    questions: List[str]
    top_k: Optional[int] = 5

class KBSearchRequest(BaseModel):
    team_id: str
    query: str
    top_k: Optional[int] = 4
    language: Optional[str] = None
    filters: Optional[Dict[str, Any]] = None

# ============================================================
# AI RESPONSE SCHEMA
# ============================================================

class AIOption(BaseModel):
    label: str
    value: str

class AIResponseModel(BaseModel):
    response: str
    agent_name: str
    intent: Optional[str] = None
    action: Optional[str] = None
    options: Optional[List[AIOption]] = None
    intent_detected: Optional[str] = None
    knowledge_sources: int = 0
    search_strategy: str = "direct"
    response_time_ms: int = 0
    handoff_started: bool = False
    handoff_id: Optional[str] = None
    booked: Optional[bool] = None
    meeting_time_iso: Optional[str] = None
    event_id: Optional[str] = None
    lead_created: Optional[bool] = None
    lead_id: Optional[str] = None
    rag_documents: Optional[List[Dict[str, Any]]] = None
    sources: Optional[List[Dict[str, Any]]] = None
    showNameInput: Optional[bool] = None
    showEmailInput: Optional[bool] = None
    showPhoneInput: Optional[bool] = None
    showReasonInput: Optional[bool] = None
    showDescriptionInput: Optional[bool] = None
    emailRequired: Optional[bool] = None
    phoneRequired: Optional[bool] = None
    reasonRequired: Optional[bool] = None
    descriptionRequired: Optional[bool] = None
    reasonOptions: Optional[List[str]] = None
    privacyNote: Optional[str] = None

def get_response_schema():
    return {
        "type": "object",
        "properties": {
            "response": {"type": "string"},
            "intent": {"type": ["string", "null"]},
            "action": {"type": ["string", "null"]},
            "options": {
                "type": ["array", "null"],
                "items": {
                    "type": "object",
                    "properties": {
                        "label": {"type": "string"},
                        "value": {"type": "string"}
                    },
                    "required": ["label", "value"],
                    "additionalProperties": False
                }
            }
        },
        "required": ["response", "intent", "action", "options"],
        "additionalProperties": False
    }

# ============================================================
# TOOL EXECUTION ENGINE
# ============================================================

async def execute_tool(tool_name: str, args: dict, team: TeamConfig, team_id: str, user_tz: str):
    try:
        if tool_name == "search_kb":
            top_k = int(args.get("top_k", 4))
            help_articles = await search_help_center_articles(team_id, args["query"], top_k, scope="widget")
            result = await search_kb(team_id, args["query"], top_k)
            docs = result.get("documents", [])
            return {
                "documents": docs,
                "help_articles": help_articles,
                "kb_status": result.get("kb_status", "error"),
                "instruction": "Prefer Help Center articles when available. Use KB documents only to supplement missing details."
            }

        if tool_name == "google_book_event":
            if not args.get("attendee_email") or not args.get("start_iso"):
                return {"error": "Missing attendee_email or start_iso"}
            
            # FIX #2: Normalize inputs for idempotency
            norm_email = normalize_idempotency_key(args["attendee_email"])
            norm_start = normalize_local_rfc3339(args["start_iso"])

            attendee_tz = validate_and_get_timezone(user_tz)
            provider = (team.calendarProvider or "").lower()
            connection_id = team.calendarConnectionId

            if provider in ["google", "microsoft"] and not connection_id:
                return {"error": f"{provider.capitalize()} calendar selected but not connected. Connect it in Settings."}

            # New model: use connections
            if provider == "microsoft":
                if not connection_id:
                    return {"error": "Microsoft calendar not connected"}
                token = await microsoft_get_valid_token(connection_id)
                event = await microsoft_create_event(
                    token, norm_start, args["end_iso"], args["title"],
                    args.get("description", ""), norm_email, attendee_tz
                )
                return {"event": event, "meeting_time_iso": norm_start}

            if provider == "google":
                if not connection_id:
                    return {"error": "Google calendar not connected"}
                token = await google_get_valid_token(connection_id)
                event = await google_create_event(
                    token, norm_start, args["end_iso"], args["title"],
                    args.get("description", ""), norm_email, attendee_tz
                )
                return {"event": event, "meeting_time_iso": norm_start}

            return {"error": "No calendar provider connected"}

        if tool_name == "hubspot_upsert":
            email_raw = (args.get("email") or "").strip()
            # FIX: Validate email before hitting HubSpot
            if not is_valid_email(email_raw):
                return {"error": "Invalid email format. Please provide a work email (e.g., name@company.com)."}
            
            email = normalize_idempotency_key(email_raw)
            firstname = args.get("name", "")
            company = args.get("company", "")
            token = await hubspot_get_valid_token(team, team_id)
            contact_id, deal_ids = await hubspot_find_contact_and_deals(token, email)
            
            if contact_id and deal_ids:
                return {"contact_id": str(contact_id), "deal_id": str(deal_ids[0]), "lead_id": str(deal_ids[0]), "existing": True}
            
            if not contact_id:
                contact_id = await hubspot_upsert_contact_only(token, email, firstname, company)
            
            deal_id = await hubspot_create_deal_and_associate(token, contact_id, f"{company} Demo")
            return {"contact_id": str(contact_id), "deal_id": str(deal_id), "lead_id": str(deal_id), "existing": False}

        if tool_name == "slack_notify_booking":
            if not args.get("prospect_email") or not args.get("meeting_time_iso"):
                return {"error": "Missing prospect_email or meeting_time_iso"}
            if team.slack_access_token:
                deal_id_str = str(args.get('lead_id', ''))
                msg = f":tada: *New Demo Booked!*\nProspect: {args.get('prospect_name', '')} ({args.get('prospect_email', '')})\nTime: {args['meeting_time_iso']}\nLead: https://app.adealo.com/leads/{deal_id_str}"
                await slack_notify(team.slack_access_token, team.slack_channel_id, msg)
            return {"ok": True}

        if tool_name == "escalate_to_human":
            widget_id = args["widget_id"]
            session_id = args["session_id"]
            reason = args["reason"]
            department = normalize_department(args.get("department"))
            if not widget_id:
                return {"escalated": False, "error": "Missing widget_id"}
            availability = await check_agent_availability(team_id, department)
            if availability["available"] and availability.get("agent"):
                agent = availability["agent"]
                assign_chat_to_user_rtdb(
                    widget_id,
                    session_id,
                    agent["user_id"],
                    reason,
                    department or agent.get("department")
                )
                return {
                    "escalated": True,
                    "reason": reason,
                    "assigned_user_id": agent["user_id"],
                    "department": department or agent.get("department")
                }
            # Fallback to broadcast escalation (agent_requested)
            await request_agent_handover(widget_id, session_id, reason, department)
            return {"escalated": True, "reason": reason, "agents_online": 0, "department": department}

        if tool_name == "assign_chat_to_user":
            user_id = args.get("user_id")
            department = normalize_department(args.get("department"))
            widget_id = args["widget_id"]
            session_id = args["session_id"]
            reason = args["reason"]
            if not widget_id:
                return {"assigned": False, "error": "Missing widget_id"}
            if not FIREBASE_DATABASE_URL:
                return {"assigned": False, "error": "Firebase DB URL missing"}
            if not user_id:
                agent = await pick_available_agent(team_id, department)
                if not agent:
                    return {"assigned": False, "error": "No available agents"}
                user_id = agent["user_id"]
                department = department or agent.get("department")
            user_doc = await asyncio.to_thread(lambda: firestore_client.collection("users").document(user_id).get())
            if not user_doc.exists:
                return {"assigned": False, "error": "User not found"}
            user_data = user_doc.to_dict() or {}
            if user_data.get("status") != "online" or not user_data.get("isAvailable"):
                return {"assigned": False, "error": "User not available"}
            assign_chat_to_user_rtdb(widget_id, session_id, user_id, reason, department)
            return {"assigned": True, "user_id": user_id, "reason": reason, "department": department}

        if tool_name == "resolve_conversation":
            widget_id = args.get("widget_id")
            session_id = args.get("session_id")
            if not widget_id or not session_id:
                return {"resolved": False, "error": "Missing widget_id or session_id"}
            await maybe_resolve_session(
                widget_id,
                session_id,
                booked=False,
                action="resolve",
                handoff_started=False,
                reason=args.get("reason") or "resolved"
            )
            return {"resolved": True}

        return {"error": f"Unknown tool: {tool_name}"}
    except Exception as e:
        log.exception("Tool error")
        return {"error": str(e)}

# ============================================================
# FASTAPI SETUP
# ============================================================

allowed_origins = [
    "https://adealo.com",
    "https://app.adealo.com",
    "https://www.adealo.com",
]

if not IS_PRODUCTION:
    allowed_origins.extend([
        "http://localhost:3000",
        "http://localhost:8080"
    ])

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-Id", "Location"],
    max_age=86400,
)

# ============================================================
# AUTHENTICATION & REPLAY PROTECTION (SHARED)
# ============================================================

async def authenticate_request(request: Request, raw_body: bytes, logger, allowed_content_types=("application/json",)):
    if not API_SECRET:
        logger.error("API_SECRET not configured - rejecting all requests")
        raise HTTPException(500, "Authentication not configured")

    content_type = request.headers.get("content-type", "")
    if not any(ct in content_type for ct in allowed_content_types):
        logger.warning(f"Invalid content-type: {content_type}")
        raise HTTPException(400, f"Content-Type must be one of: {', '.join(allowed_content_types)}")

    received_hmac = request.headers.get("x-hmac-signature")
    if not received_hmac:
        logger.warning("No HMAC signature provided in request")
        raise HTTPException(401, "Authentication required")

    timestamp_str = request.headers.get("x-timestamp")
    if not timestamp_str:
        logger.warning("No timestamp provided in request")
        raise HTTPException(401, "Timestamp required")

    try:
        request_timestamp = int(timestamp_str)
        current_time = int(time.time())

        if current_time - request_timestamp > 300:
            logger.warning(f"Request timestamp too old: {request_timestamp} vs {current_time}")
            raise HTTPException(401, "Request expired")

        if request_timestamp - current_time > 60:
            logger.warning(f"Request timestamp far in future: {request_timestamp} vs {current_time}")
            raise HTTPException(401, "Request timestamp invalid")
    except (ValueError, TypeError):
        logger.warning("Invalid timestamp format")
        raise HTTPException(401, "Invalid timestamp")

    message_to_sign = (
        str(request_timestamp).encode()
        + b"." + request.method.encode()
        + b"." + request.url.path.encode()
        + b"." + raw_body
    )

    expected_hmac = hmac.new(
        API_SECRET.encode(),
        message_to_sign,
        hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(received_hmac, expected_hmac):
        logger.warning("Invalid HMAC signature")
        raise HTTPException(401, "Invalid authentication")
    
    return request_timestamp

# ============================================================
# SHARED PROCESSING LOGIC
# ============================================================

async def process_request_logic(req: ProcessMessageRequest, request_timestamp: int, raw_body: bytes, logger, is_streaming: bool = False):
    """
    Core processing logic. Returns a tuple: (status, data, handoff_info)
    - "cached": Return cached response (caller must release lock)
    - "immediate": Return immediate response (caller must release lock)
    - "processing": Return processing data (caller MUST release lock)
    """
    # NOTE: Lock acquisition is handled by the caller (endpoint)
    
    if STRICT_REPLAY_PROTECTION and not req.message_id:
        replay_nonce_key = f"replay:{request_timestamp}:{hashlib.md5(raw_body).hexdigest()[:16]}"
        ok = await r_setnx(replay_nonce_key, "1", REPLAY_WINDOW_SECONDS)
        if not ok:
            logger.warning(f"Strict replay protection hit for nonce {replay_nonce_key}")
            raise HTTPException(409, "Duplicate request detected (strict replay protection)")

    idempotency_key = None
    if req.message_id:
        idempotency_key = f"idempotent:{req.widget_id}:{req.session_id}:{req.message_id}"
        ok = await r_setnx(idempotency_key, "1", SESSION_TTL)
        if not ok:
            logger.info(f"Duplicate message_id {req.message_id}")
            cached_response = await r_get(f"response:{idempotency_key}")
            if cached_response:
                return "cached", json.loads(cached_response), None
            safe_response = {
                "response": "Message already processed.",
                "agent_name": "System",
                "knowledge_sources": 0,
                "search_strategy": "direct",
                "response_time_ms": 0,
                "handoff_started": False
            }
            return "cached", safe_response, None

    try:
        if not req.message or not isinstance(req.message, str):
            raise HTTPException(400, "Invalid message")
        if len(req.message.strip()) > 4000:
            req.message = req.message.strip()[:4000] + "..."

        widget_doc = await asyncio.to_thread(
            lambda: firestore_client.collection("widgets").document(req.widget_id).get()
        )
        if not widget_doc.exists:
            raise HTTPException(404, f"Widget not found: {req.widget_id}")
        widget_data = widget_doc.to_dict()
        team_id = widget_data.get("base", {}).get("teamId") or widget_data.get("teamId")
        if not team_id:
            raise HTTPException(500, "Widget missing teamId")

        team = await load_team_cached(team_id)

        agent_id = (
            req.agent_id
            or widget_data.get("agentId")
            or (widget_data.get("base") or {}).get("agentId")
            or team.defaultAgentId
        )

        agent: AgentConfig
        if agent_id:
            try:
                agent = await load_agent_cached(agent_id)
                if agent.teamId and agent.teamId != team_id:
                    logger.warning(f"Agent/team mismatch for agent {agent_id}")
                    agent = agent_from_team(team, team_id)
            except Exception as e:
                logger.warning(f"Failed to load agent {agent_id}: {e}")
                agent = agent_from_team(team, team_id)
        else:
            agent = agent_from_team(team, team_id)

        state, history, _ = await asyncio.gather(
            load_state(team_id, req.session_id),
            load_history(team_id, req.session_id),
            moderate(req.message, team_id, req.session_id)
        )

        if not state.get("first_touch_stored"):
            if req.utm_source: state["first_touch_utm_source"] = req.utm_source
            if req.utm_medium: state["first_touch_utm_medium"] = req.utm_medium
            if req.utm_campaign: state["first_touch_utm_campaign"] = req.utm_campaign
            if req.page_url: state["first_page_url"] = req.page_url
            if req.page_title: state["first_page_title"] = req.page_title
            if req.locale: state["locale"] = req.locale
            if req.device_type: state["device_type"] = req.device_type
            state["first_touch_stored"] = True

        if req.page_url: state["last_page_url"] = req.page_url
        if req.page_title: state["last_page_title"] = req.page_title
        if req.utm_source: state["last_touch_utm_source"] = req.utm_source
        if req.utm_medium: state["last_touch_utm_medium"] = req.utm_medium
        if req.utm_campaign: state["last_touch_utm_campaign"] = req.utm_campaign

        # ✅ FIX #1: Define user_tz EARLY (before slot generation)
        user_tz = validate_and_get_timezone(req.user_timezone or state.get("user_timezone") or "UTC")
        state["user_timezone"] = user_tz

        # AI usage budget check (soft degrade)
        try:
            budget = await check_ai_budget(team_id, team.aiUsageLimits)
            if not budget.get("allowed", True):
                limits = team.aiUsageLimits or {}
                action_mode = (limits.get("action") or "handoff").lower()
                final_text = "AI is temporarily unavailable due to usage limits."
                handoff_started = False

                if action_mode == "handoff":
                    tool_result = await execute_tool(
                        "escalate_to_human",
                        {
                            "widget_id": req.widget_id,
                            "session_id": req.session_id,
                            "reason": "AI usage limit reached",
                            "department": state.get("requested_department") or detect_department_from_text(req.message)
                        },
                        team, team_id, user_tz
                    )
                    handoff_started = tool_result.get("escalated", False)
                    if handoff_started:
                        final_text = "AI is temporarily unavailable due to usage limits. Connecting you with a human agent now."

                history.append({"role": "user", "content": req.message})
                history.append({"role": "assistant", "content": final_text})
                await save_history(team_id, req.session_id, history)

                response_obj = {
                    "response": final_text,
                    "agent_name": agent.agent_name,
                    "handoff_started": handoff_started,
                    "handoff_id": f"{req.widget_id}:{req.session_id}" if handoff_started else None,
                    "intent": "handoff" if handoff_started else None,
                    "action": "confirm_handoff" if handoff_started else None,
                    "options": None
                }

                if idempotency_key:
                    await r_setex(f"response:{idempotency_key}", SESSION_TTL, json.dumps(response_obj))

                return "immediate", response_obj, {"started": handoff_started, "id": f"{req.widget_id}:{req.session_id}" if handoff_started else None}
        except Exception as e:
            logger.warning(f"AI budget check failed: {e}")

        msg = (req.message or "").strip()
        email_match = re.search(r"([^\s@]+@[^\s@]+\.[^\s@]+)", msg)
        if email_match:
            email = email_match.group(1).strip(".,;:()[]{}<>\"'")
            if is_valid_email(email):
                state["email"] = email

        # Detect department intent from message or option value
        detected_department = normalize_department(req.optionValue) or detect_department_from_text(msg)
        if detected_department:
            state["requested_department"] = detected_department
            try:
                set_session_chat_type(req.widget_id, req.session_id, detected_department)
            except Exception as e:
                logger.warning(f"Failed to set chatType for session {req.session_id}: {e}")

        # ✅ FIX A: Server-side slot generation & ISO value handling
        if is_booking_intent(req.message) and not state.get("meeting_time_iso"):
            slots = generate_demo_slots(agent, user_tz=user_tz, days=10, max_slots=6)
            if slots:
                state["offered_slots"] = slots  # Store list of ISO strings
                await save_state(team_id, req.session_id, state)
                
                # Return IMMEDIATE response with structured options (values = ISO)
                return "immediate", {
                    "response": "Great! Here are available times:",
                    "agent_name": agent.agent_name,
                    "intent": "book_demo",
                    "action": "offer_times",
                    "options": [{"label": format_slot_label(s, user_tz), "value": s} for s in slots],
                    "handoff_started": False
                }, None

        # ✅ FIX A: Correct selection logic (works with ISO values)
        if req.optionValue and isinstance(req.optionValue, str):
            offered = set(state.get("offered_slots", []))
            if req.optionValue in offered:
                state["meeting_time_iso"] = req.optionValue
                state.pop("offered_slots", None)  # Clear offers after selection
                
                # Compute end time (required for google_book_event tool)
                try:
                    start = datetime.fromisoformat(state["meeting_time_iso"])
                    end = start + timedelta(minutes=agent.meeting_duration_minutes)
                    state["meeting_end_time_iso"] = end.isoformat()
                except Exception as e:
                    logger.error(f"Error computing end time: {e}")
                    # Fallback: try to parse without timezone
                    start_str = state["meeting_time_iso"]
                    end_str = start_str[:19] if len(start_str) > 19 else start_str
                    state["meeting_end_time_iso"] = end_str

                await save_state(team_id, req.session_id, state)

        await save_state(team_id, req.session_id, state)
        
        tools_disabled = False
        try:
            mod_disabled_key = f"mod_disabled:{team_id}:{req.session_id}"
            tools_disabled = await r_exists(mod_disabled_key)
        except Exception:
            pass

        allowed_tools = tools_for_state(state, tools_disabled=tools_disabled)

        explicit_handoff = (req.action == "request_handoff") or (str(req.optionValue or "").strip().lower() in {"talk_to_human", "talk to human", "talk_with_human", "talk with human"})
        human_request_detected = explicit_handoff or detect_human_request(req.message)
        try:
            if await is_rate_limited(team_id, req.session_id, widget_id=req.widget_id):
                if human_request_detected and not await is_escalation_bypass_exhausted(team_id, req.session_id):
                    logger.info(f"Rate limited but allowing escalation bypass")
                else:
                    raise HTTPException(429, "Rate limit exceeded")
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Rate limit check failed: {e}")
            raise HTTPException(503, "Rate limit service unavailable")

        if human_request_detected:
            capture_cfg = (agent.handoff_settings or {}).get("capture") or {}
            capture_fields = capture_cfg.get("fields") or {}
            capture_enabled = capture_cfg.get("enabled", True)

            if not explicit_handoff and capture_enabled:
                show_name = capture_fields.get("name") is True
                show_email = capture_fields.get("email", True) is not False
                show_phone = capture_fields.get("phone") is True
                show_reason = capture_fields.get("reason", True) is not False
                show_description = capture_fields.get("description", True) is not False

                final_text = (
                    "I can connect you with a human agent. "
                    "Please share your email and what you need help with so I can route this properly."
                )

                history.append({"role": "user", "content": req.message})
                history.append({"role": "assistant", "content": final_text})
                await save_history(team_id, req.session_id, history)

                response_obj = {
                    "response": final_text,
                    "agent_name": agent.agent_name,
                    "handoff_started": False,
                    "handoff_id": None,
                    "intent": "handoff",
                    "action": "request_handoff",
                    "options": None,
                    "showNameInput": show_name,
                    "showEmailInput": show_email,
                    "showPhoneInput": show_phone,
                    "showReasonInput": show_reason,
                    "showDescriptionInput": show_description,
                    "emailRequired": capture_cfg.get("emailRequired", True),
                    "phoneRequired": capture_cfg.get("phoneRequired", False),
                    "reasonRequired": capture_cfg.get("reasonRequired", True),
                    "descriptionRequired": capture_cfg.get("descriptionRequired", False),
                    "reasonOptions": capture_cfg.get("reasonOptions") or ["Sales", "Support", "Billing", "Other"],
                    "privacyNote": capture_cfg.get("privacyNote") or "We'll use this to follow up about your request."
                }

                if idempotency_key:
                    await r_setex(f"response:{idempotency_key}", SESSION_TTL, json.dumps(response_obj))

                return "immediate", response_obj, {"started": False, "id": None}

            bypass_key = f"escalation_bypass:{team_id}:{req.session_id}"
            bypass_used = await r_exists(bypass_key)

            if not bypass_used:
                logger.info(f"Using escalation bypass for session {req.session_id}")
                await r_setex(bypass_key, 300, "1")
                preferred_department = state.get("requested_department") or detect_department_from_text(req.message)
                tool_result = await execute_tool(
                    "escalate_to_human",
                    {
                        "widget_id": req.widget_id,
                        "session_id": req.session_id,
                        "reason": "User requested human assistance",
                        "department": preferred_department
                    },
                    team, team_id, user_tz
                )
                handoff_started = tool_result.get("escalated", False)
                final_text = "Connecting you with a human agent now. One moment! 😊" if handoff_started else "No human agents online right now, but I can still help you."
                
                history.append({"role": "user", "content": req.message})
                history.append({"role": "assistant", "content": final_text})
                await save_history(team_id, req.session_id, history)

                response_obj = {
                    "response": final_text,
                    "agent_name": agent.agent_name,
                    "handoff_started": handoff_started,
                    "handoff_id": f"{req.widget_id}:{req.session_id}" if handoff_started else None,
                    "intent": "handoff" if handoff_started else None,
                    "action": "confirm_handoff" if handoff_started else None,
                    "options": None
                }
                
                if idempotency_key:
                    await r_setex(f"response:{idempotency_key}", SESSION_TTL, json.dumps(response_obj))
                
                return "immediate", response_obj, {"started": handoff_started, "id": f"{req.widget_id}:{req.session_id}"}

        # Kill switch: respect widget routing AI state
        try:
            raw_routing = widget_data.get("routing") or (widget_data.get("base") or {}).get("routing") or {}
            first_responder = str(raw_routing.get("firstResponder") or "ai").lower()
            ai_state = str(raw_routing.get("aiState") or "").lower()
            routing_allows_ai = (first_responder in {"ai", "hybrid"}) and ai_state != "off"

            if not routing_allows_ai:
                final_text = "Thanks! A human agent will respond shortly."
                handoff_started = False
                handoff_id = None

                try:
                    tool_result = await execute_tool(
                        "escalate_to_human",
                        {
                            "widget_id": req.widget_id,
                            "session_id": req.session_id,
                            "reason": "AI disabled",
                            "department": state.get("requested_department") or detect_department_from_text(req.message)
                        },
                        team, team_id, user_tz
                    )
                    handoff_started = tool_result.get("escalated", False)
                    if handoff_started:
                        final_text = "Connecting you with a human agent now. One moment! 😊"
                        handoff_id = f"{req.widget_id}:{req.session_id}"
                except Exception as e:
                    logger.warning(f"Handoff failed after AI disabled: {e}")

                history.append({"role": "user", "content": req.message})
                history.append({"role": "assistant", "content": final_text})
                await save_history(team_id, req.session_id, history)

                response_obj = {
                    "response": final_text,
                    "agent_name": agent.agent_name,
                    "handoff_started": handoff_started,
                    "handoff_id": handoff_id,
                    "intent": "handoff" if handoff_started else None,
                    "action": "confirm_handoff" if handoff_started else None,
                    "options": None
                }

                if idempotency_key:
                    await r_setex(f"response:{idempotency_key}", SESSION_TTL, json.dumps(response_obj))

                return "immediate", response_obj, {"started": handoff_started, "id": handoff_id}
        except Exception as e:
            logger.warning(f"AI routing check failed: {e}")

        system_prompt = await build_system_prompt(team_id, agent, state)
        messages = [{"role": "system", "content": system_prompt}]
        
        context_parts = []
        if req.intent: context_parts.append(f"intent: {req.intent}")
        if req.action: context_parts.append(f"action: {req.action}")
        if req.optionValue: context_parts.append(f"optionValue: {req.optionValue}")
        if req.user_timezone: context_parts.append(f"timezone: {req.user_timezone}")
        if req.page_title: context_parts.append(f"page_title: {req.page_title}")
        if req.utm_source: context_parts.append(f"utm_source: {req.utm_source}")
        if req.utm_medium: context_parts.append(f"utm_medium: {req.utm_medium}")
        if req.utm_campaign: context_parts.append(f"utm_campaign: {req.utm_campaign}")

        if context_parts:
            messages.append({
                "role": "system",
                "content": "SESSION_CONTEXT_JSON:\n" + json.dumps({
                    "intent": req.intent, "action": req.action, "optionValue": req.optionValue,
                    "timezone": req.user_timezone, "page_title": req.page_title,
                    "utm": {"source": req.utm_source, "medium": req.utm_medium, "campaign": req.utm_campaign}
                }, ensure_ascii=False)
            })

        messages.extend([*history, {"role": "user", "content": req.message}])

        history.append({"role": "user", "content": req.message})
        await save_history(team_id, req.session_id, history)

        # ✅ LOGGING TO VERIFY GATING
        logger.info(f"state.email={state.get('email')} meeting_time_iso={state.get('meeting_time_iso')}")
        logger.info("allowed_tools=" + ",".join([t["name"] for t in allowed_tools]))

        return "processing", {
            "team": team,
            "agent": agent,
            "team_id": team_id,
            "messages": messages,
            "history": history,
            "user_tz": user_tz,
            "allowed_tools": allowed_tools,
            "idempotency_key": idempotency_key,
        }, None

    except Exception as e:
        logger.exception("Error in process_request_logic")
        raise

# ============================================================
# REALTIME API ENDPOINTS (NEW - WEBRTC CONTROL)
# ============================================================

class RealtimeSecretRequest(BaseModel):
    widget_id: str
    session_id: str
    agent_id: Optional[str] = None
    voice: Optional[str] = "marin"
    model: Optional[str] = None
    prompt_id: Optional[str] = None
    prompt_version: Optional[str] = None
    prompt_vars: Optional[dict] = None

@app.post("/realtime/client-secret")
async def realtime_client_secret(req: RealtimeSecretRequest, request: Request):
    """Standard OpenAI ephemeral key generation."""
    correlation_id = hashlib.md5(f"{req.widget_id}:{req.session_id}:{time.time()}".encode()).hexdigest()[:16]
    logger = logging.LoggerAdapter(logging.getLogger("adealo"), {"cid": correlation_id})

    raw_body = await request.body()
    _ = await authenticate_request(request, raw_body, logger)

    widget_doc = await asyncio.to_thread(
        lambda: firestore_client.collection("widgets").document(req.widget_id).get()
    )
    if not widget_doc.exists:
        raise HTTPException(404, f"Widget not found: {req.widget_id}")
    widget_data = widget_doc.to_dict()
    team_id = widget_data.get("base", {}).get("teamId") or widget_data.get("teamId")
    if not team_id:
        raise HTTPException(500, "Widget missing teamId")

    team = await load_team_cached(team_id)
    agent_id = (
        req.agent_id
        or widget_data.get("agentId")
        or (widget_data.get("base") or {}).get("agentId")
        or team.defaultAgentId
    )
    if agent_id:
        try:
            agent = await load_agent_cached(agent_id)
            if agent.teamId and agent.teamId != team_id:
                logger.warning(f"Agent/team mismatch for agent {agent_id}")
                agent = agent_from_team(team, team_id)
        except Exception as e:
            logger.warning(f"Failed to load agent {agent_id}: {e}")
            agent = agent_from_team(team, team_id)
    else:
        agent = agent_from_team(team, team_id)
    state = await load_state(team_id, req.session_id)
    system_prompt = await build_system_prompt(team_id, agent, state)

    session_payload = {
        "session": {
            "type": "realtime",
            "model": req.model or MODEL,
            "output_modalities": ["audio"],
            "audio": {
                "input": {
                    "format": {"type": "audio/pcm", "rate": 24000},
                    "turn_detection": {"type": "server_vad"}
                },
                "output": {"voice": req.voice or "marin"},
            },
            "instructions": system_prompt,
            "tools": tools
        }
    }

    if req.prompt_id:
        session_payload["session"]["prompt"] = {
            "id": req.prompt_id,
            **({"version": req.prompt_version} if req.prompt_version else {}),
            **({"variables": req.prompt_vars} if req.prompt_vars else {}),
        }

    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.post(
            "https://api.openai.com/v1/realtime/client_secrets",
            headers={
                "Authorization": f"Bearer {OPENAI_API_KEY}",
                "Content-Type": "application/json",
            },
            json=session_payload,
        )

    if not r.is_success:
        logger.error(f"Realtime client secret failed: {r.status_code} {r.text[:500]}")
        raise HTTPException(502, "Failed to create realtime client secret")

    data = r.json()
    value = data.get("value")
    if not value and isinstance(data.get("client_secret"), dict):
        value = data.get("client_secret", {}).get("value")
    logger.info(f"Realtime client secret response keys={list(data.keys())} value_len={len(value) if value else 0}")
    return {"value": value, "raw": data}

@app.post("/api/realtime/webrtc")
async def realtime_webrtc(request: Request, widget_id: Optional[str] = None, session_id: Optional[str] = None, voice: Optional[str] = "marin", model: Optional[str] = None):
    """Exchange WebRTC SDP with OpenAI on the server."""
    correlation_id = hashlib.md5(f"{widget_id}:{session_id}:{time.time()}".encode()).hexdigest()[:16]
    logger = logging.LoggerAdapter(logging.getLogger("adealo"), {"cid": correlation_id})

    raw_body = await request.body()
    _ = await authenticate_request(request, raw_body, logger, allowed_content_types=("application/sdp",))
    if not raw_body:
        raise HTTPException(400, "Missing SDP body")

    session_config = {
        "type": "realtime",
        "model": model or "gpt-realtime",
        "output_modalities": ["audio"],
        "audio": {
            "input": {
                "format": {"type": "audio/pcm", "rate": 24000},
                "turn_detection": {"type": "server_vad"}
            },
            "output": {"voice": voice or "marin"},
        }
    }

    if widget_id:
        widget_doc = await asyncio.to_thread(
            lambda: firestore_client.collection("widgets").document(widget_id).get()
        )
        if not widget_doc.exists:
            raise HTTPException(404, f"Widget not found: {widget_id}")
        widget_data = widget_doc.to_dict()
        team_id = widget_data.get("base", {}).get("teamId") or widget_data.get("teamId")
        if not team_id:
            raise HTTPException(500, "Widget missing teamId")

        team = await load_team_cached(team_id)
        agent_id = (
            widget_data.get("agentId")
            or (widget_data.get("base") or {}).get("agentId")
            or team.defaultAgentId
        )
        if agent_id:
            try:
                agent = await load_agent_cached(agent_id)
                if agent.teamId and agent.teamId != team_id:
                    logger.warning(f"Agent/team mismatch for agent {agent_id}")
                    agent = agent_from_team(team, team_id)
            except Exception as e:
                logger.warning(f"Failed to load agent {agent_id}: {e}")
                agent = agent_from_team(team, team_id)
        else:
            agent = agent_from_team(team, team_id)
        state = await load_state(team_id, session_id) if session_id else {}
        session_config["instructions"] = await build_system_prompt(team_id, agent, state)
        session_config["tools"] = tools

    async with httpx.AsyncClient(timeout=10.0) as client:
        sdp_text = raw_body.decode("utf-8", errors="ignore")
        multipart = {
            "sdp": (None, sdp_text),
            "session": (None, json.dumps(session_config)),
        }
        r = await client.post(
            "https://api.openai.com/v1/realtime/calls",
            headers={
                "Authorization": f"Bearer {OPENAI_API_KEY}",
                "Accept": "application/sdp",
            },
            files=multipart,
        )

    if not r.is_success:
        logger.error(f"Realtime SDP exchange failed: {r.status_code} {r.text[:500]}")
        raise HTTPException(
            status_code=502,
            detail={"upstream_status": r.status_code, "upstream_body": r.text},
        )

    return Response(content=r.text, media_type="application/sdp", status_code=r.status_code)

@app.options("/api/realtime/webrtc")
async def realtime_webrtc_options():
    return Response(status_code=204)

@app.websocket("/realtime/control")
async def realtime_control(websocket: WebSocket):
    """
    WebSocket Control Plane for WebRTC Realtime.
    Handles Auth via first message, and intercepts tool calls.
    """
    await websocket.accept()
    
    correlation_id = hashlib.md5(f"{time.time()}".encode()).hexdigest()[:16]
    logger = logging.LoggerAdapter(logging.getLogger("adealo"), {"cid": correlation_id})
    
    try:
        # 1. FIRST MESSAGE AUTH
        try:
            init_msg = await websocket.receive_json()
        except json.JSONDecodeError:
            await websocket.close(code=1008, reason="Invalid JSON")
            return

        if init_msg.get("type") != "auth":
            await websocket.close(code=1008, reason="First message must be 'auth'")
            return

        widget_id = init_msg.get("widget_id")
        session_id = init_msg.get("session_id")
        received_hmac = init_msg.get("x-hmac-signature")
        timestamp_str = init_msg.get("x-timestamp")

        if not widget_id or not session_id or not received_hmac or not timestamp_str:
            await websocket.close(code=1008, reason="Missing auth fields")
            return

        try:
            request_timestamp = int(timestamp_str)
            current_time = int(time.time())
            if current_time - request_timestamp > 300 or request_timestamp - current_time > 60:
                await websocket.close(code=1008, reason="Invalid timestamp")
                return
            
            canonical_string = f"{timestamp_str}.WS.{websocket.scope.get('path', '/realtime/control')}.{widget_id}.{session_id}"
            
            expected_hmac = hmac.new(
                API_SECRET.encode(),
                canonical_string.encode(),
                hashlib.sha256
            ).hexdigest()
            
            if not hmac.compare_digest(received_hmac, expected_hmac):
                await websocket.close(code=1008, reason="Invalid HMAC")
                return
                
        except Exception as e:
            logger.error(f"WS Auth error: {e}")
            await websocket.close(code=1008, reason="Auth failed")
            return

        # 2. Load Context
        widget_doc = await asyncio.to_thread(
            lambda: firestore_client.collection("widgets").document(widget_id).get()
        )
        if not widget_doc.exists:
            await websocket.close(code=1008, reason="Widget not found")
            return
        
        widget_data = widget_doc.to_dict()
        team_id = widget_data.get("base", {}).get("teamId") or widget_data.get("teamId")
        if not team_id:
            await websocket.close(code=1008, reason="Team ID missing")
            return
            
        team = await load_team_cached(team_id)
        agent_id = (
            widget_data.get("agentId")
            or (widget_data.get("base") or {}).get("agentId")
            or team.defaultAgentId
        )
        if agent_id:
            try:
                agent = await load_agent_cached(agent_id)
                if agent.teamId and agent.teamId != team_id:
                    logger.warning(f"Agent/team mismatch for agent {agent_id}")
                    agent = agent_from_team(team, team_id)
            except Exception as e:
                logger.warning(f"Failed to load agent {agent_id}: {e}")
                agent = agent_from_team(team, team_id)
        else:
            agent = agent_from_team(team, team_id)
        state = await load_state(team_id, session_id)
        history = await load_history(team_id, session_id)
        
        # 3. Send Context to Client
        context_prompt = await build_system_prompt(team_id, agent, state)
        await websocket.send_json({
            "type": "adealo.context",
            "data": {
                "instructions": context_prompt,
                "tools": tools
            }
        })

        logger.info("Control WebSocket connected. Listening for events...")
        
        # 4. Event Loop
        while True:
            try:
                data = await websocket.receive_json()
            except json.JSONDecodeError:
                logger.warning("Received non-JSON payload, skipping")
                continue
            except Exception as e:
                logger.error(f"WebSocket receive error: {e}")
                break

            event_type = data.get("type")
            
            # --- EVENT INTERCEPTION LOGIC ---

            # 1. Transcript / User Message Received
            if event_type == "conversation.item.created":
                item = data.get("item", {})
                if item.get("role") == "user":
                    transcript = ""
                    content = item.get("content", [])
                    for c in content:
                        if isinstance(c, dict) and c.get("type") == "input_text":
                            transcript = c.get("text", "")
                            break
                    
                    if not transcript:
                        continue

                    # FIX #8: Privacy - Log length + snippet only
                    log_info = transcript[:50] + "..." if len(transcript) > 50 else transcript
                    logger.info(f"Transcript received ({len(transcript)} chars): {log_info}")

                    # A. Moderation
                    try:
                        await moderate(transcript, team_id, session_id)
                    except HTTPException:
                        tool_result = {
                            "type": "conversation.item.create",
                            "item": {
                                "type": "message",
                                "role": "user",
                                "content": [{"type": "input_text", "text": "I cannot process that request."}]
                            }
                        }
                        await websocket.send_json(tool_result)
                        continue

                    # B. Rate Limit
                    if await is_rate_limited(team_id, session_id, widget_id=widget_id):
                        tool_result = {
                            "type": "conversation.item.create", 
                            "item": {"type": "message", "role": "system", "content": [{"type": "input_text", "text": "Rate limit exceeded."}]}
                        }
                        await websocket.send_json(tool_result)
                        continue
                    
                    # C. Save to History (Server State)
                    history.append({"role": "user", "content": transcript})
                    await save_history(team_id, session_id, history)

            # 2. Tool Call Detected (Standard Realtime Flow)
            elif event_type == "response.done":
                response_data = data.get("response", {})
                output = response_data.get("output", [])

                for item in output:
                    if item.get("type") == "function_call":
                        func_name = item.get("name")
                        args_json = item.get("arguments")
                        call_id = item.get("call_id")

                        logger.info(f"Tool call intercepted: {func_name}")

                        try:
                            args = json.loads(args_json)

                            if func_name == "resolve_conversation":
                                await maybe_resolve_session(
                                    widget_id,
                                    session_id,
                                    booked=False,
                                    action="resolve",
                                    handoff_started=False,
                                    reason=args.get("reason") or "resolved"
                                )
                                tool_result_payload = {
                                    "type": "conversation.item.create",
                                    "item": {
                                        "type": "function_call_output",
                                        "call_id": call_id,
                                        "output": json.dumps({"resolved": True})
                                    }
                                }
                                await websocket.send_json(tool_result_payload)
                                await websocket.send_json({"type": "response.create", "response": {}})
                                continue

                            # Execute Tool
                            result = await execute_tool(
                                func_name,
                                args,
                                team,
                                team_id,
                                state.get("user_timezone", "UTC")
                            )

                            # Send result back to client
                            tool_result_payload = {
                                "type": "conversation.item.create",
                                "item": {
                                    "type": "function_call_output",
                                    "call_id": call_id,
                                    "output": json.dumps(result)
                                }
                            }
                            await websocket.send_json(tool_result_payload)

                            # Trigger new response
                            await websocket.send_json({"type": "response.create", "response": {}})

                        except Exception as e:
                            logger.error(f"Tool execution failed: {e}")
                            error_payload = {
                                "type": "conversation.item.create",
                                "item": {
                                    "type": "function_call_output",
                                    "call_id": call_id,
                                    "output": json.dumps({"error": str(e)})
                                }
                            }
                            await websocket.send_json(error_payload)
                            await websocket.send_json({"type": "response.create", "response": {}})

            # 3. Direct Tool Call (Widget-driven)
            elif event_type == "tool_call":
                func_name = data.get("name")
                args_json = data.get("arguments")
                call_id = data.get("call_id")
                
                logger.info(f"Direct tool call received: {func_name}")
                
                try:
                    args = json.loads(args_json)

                    if func_name == "resolve_conversation":
                        await maybe_resolve_session(
                            widget_id,
                            session_id,
                            booked=False,
                            action="resolve",
                            handoff_started=False,
                            reason=args.get("reason") or "resolved"
                        )
                        tool_result_payload = {
                            "type": "tool_output",
                            "call_id": call_id,
                            "output": json.dumps({"resolved": True})
                        }
                        await websocket.send_json(tool_result_payload)
                        continue
                    
                    # Execute Tool
                    result = await execute_tool(
                        func_name, 
                        args, 
                        team, 
                        team_id, 
                        state.get("user_timezone", "UTC")
                    )

                    # Send result back to widget
                    tool_result_payload = {
                        "type": "tool_output",
                        "call_id": call_id,
                        "output": json.dumps(result)
                    }
                    await websocket.send_json(tool_result_payload)
                    
                except Exception as e:
                    logger.error(f"Direct tool execution failed: {e}")
                    error_payload = {
                        "type": "tool_output",
                        "call_id": call_id,
                        "output": json.dumps({"error": str(e)})
                    }
                    await websocket.send_json(error_payload)

    except WebSocketDisconnect:
        logger.info("Control client disconnected")
    except Exception as e:
        logger.exception("Realtime control error")
        try:
            await websocket.close(code=1011, reason=str(e))
        except:
            pass

# ============================================================
# UTILS (MOVED UP FOR ACCESS)
# ============================================================

def safe_parse_ai_json(raw: str) -> dict:
    if not raw:
        return {"response": "Sorry—something went wrong. Can you try again?", "intent": None, "action": None, "options": None}
    try:
        obj = json.loads(raw)
        # guarantee required keys
        return {
            "response": obj.get("response") or "",
            "intent": obj.get("intent"),
            "action": obj.get("action"),
            "options": obj.get("options"),
        }
    except Exception:
        # if model ever outputs plain text, salvage it
        return {"response": raw.strip(), "intent": None, "action": None, "options": None}

def extract_json_from_output(response) -> Optional[str]:
    # FIX: Hardened extraction to handle Response API objects correctly
    try:
        if getattr(response, "output_text", None):
            return response.output_text
    except Exception:
        pass

    for item in getattr(response, "output", []) or []:
        item_type = getattr(item, "type", None)
        if item_type == "message":
            content = getattr(item, "content", None)
            if content and isinstance(content, list):
                for block in content:
                    block_type = getattr(block, "type", None)
                    if block_type == "refusal":
                        return json.dumps({"response": "I can't help with that request."})
                    # Accept both output_text and summary_text
                    if block_type in ("output_text", "summary_text"):
                        text = getattr(block, "text", None)
                        if text and text.strip():
                            return text
    return None

def extract_usage_tokens(response) -> int:
    try:
        usage = getattr(response, "usage", None)
        if isinstance(usage, dict):
            return int(usage.get("total_tokens") or usage.get("totalTokens") or 0)
        if usage is not None:
            return int(getattr(usage, "total_tokens", 0) or 0)
    except Exception:
        pass
    return 0

# ============================================================
# PROCESS MESSAGE (TEXT) - MAIN ENDPOINT
# ============================================================

@app.post("/process-message")
async def process_message(req: ProcessMessageRequest, request: Request):
    start_time = time.time()
    correlation_id = hashlib.md5(f"{req.widget_id}:{req.session_id}:{req.message_id or time.time()}".encode()).hexdigest()[:16]
    logger = logging.LoggerAdapter(logging.getLogger("adealo"), {"cid": correlation_id})
    logger.info(f"Processing message: widget_id={req.widget_id}, session_id={req.session_id}")

    raw_body = await request.body()
    request_timestamp = await authenticate_request(request, raw_body, logger)

    # ✅ FIX #3: Manage inflight lock in the endpoint
    inflight_key = f"inflight:{req.widget_id}:{req.session_id}"
    lock_acquired = False
    
    try:
        # Acquire lock
        ok = True
        if redis_available and redis_client:
            try:
                ok = await redis_client.set(inflight_key, "1", ex=INFLIGHT_LOCK_TTL, nx=True)
            except Exception as e:
                logger.warning(f"Redis inflight lock failed; proceeding without lock: {e}")
                ok = True
                lock_acquired = False
        if not ok:
            logger.warning(f"Concurrent request detected for session {req.session_id}")
            raise HTTPException(409, "Request already in progress for this session")
        if redis_available and ok:
            lock_acquired = True
        
        # Call logic (lock acquired inside)
        status, data, handoff_info = await process_request_logic(req, request_timestamp, raw_body, logger, is_streaming=False)
        
        # ✅ FIX #3: ALWAYS release lock at the end of successful execution
        if lock_acquired:
            await r_delete(inflight_key)
            
        if status == "cached":
            return AIResponseModel(**data, response_time_ms=int((time.time() - start_time) * 1000))
        
        if status == "immediate":
            return AIResponseModel(**data, response_time_ms=int((time.time() - start_time) * 1000))

        # Extract context from processing result
        team = data["team"]
        agent = data["agent"]
        team_id = data["team_id"]
        messages = data["messages"]
        history = data["history"]
        user_tz = data["user_tz"]
        allowed_tools = data["allowed_tools"]
        idempotency_key = data["idempotency_key"]

        # MAIN LOGIC FLOW (Non-Streaming)
        safety_identifier = hashlib.md5(f"{req.user_id}:{req.widget_id}".encode()).hexdigest()[:16]
        
        # ============================================================
        # PATCH: OPTIMIZED STATELESS TOOL LOOP (NON-STREAMING)
        # ============================================================
        
        # 1) First call (store false)
        try:
            first_response = await async_client.responses.create(
                model=MODEL,
                input=messages,
                tools=allowed_tools,
                tool_choice="auto",
                store=False,
                timeout=OPENAI_TIMEOUT_SECONDS,
                safety_identifier=safety_identifier,
                metadata={"cid": correlation_id},
                text={
                    "format": {
                        "type": "json_schema",
                        "name": "ai_chat_response",
                        "strict": True,
                        "schema": get_response_schema()
                    }
                }
            )
        except Exception as e:
            logger.exception("AI error")
            final_text = "AI is temporarily unavailable. A human agent will follow up shortly."
            handoff_started = False
            handoff_id = None
            try:
                tool_result = await execute_tool(
                    "escalate_to_human",
                    {
                        "widget_id": req.widget_id,
                        "session_id": req.session_id,
                        "reason": "AI error",
                        "department": state.get("requested_department") or detect_department_from_text(req.message)
                    },
                    team, team_id, user_tz
                )
                handoff_started = tool_result.get("escalated", False)
                if handoff_started:
                    final_text = "Connecting you with a human agent now. One moment! 😊"
                    handoff_id = f"{req.widget_id}:{req.session_id}"
            except Exception as tool_error:
                logger.warning(f"Handoff failed after AI error: {tool_error}")

            history.append({"role": "assistant", "content": final_text})
            await save_history(team_id, req.session_id, history)

            response_obj = AIResponseModel(
                response=final_text,
                agent_name=agent.agent_name,
                intent="handoff" if handoff_started else None,
                action="confirm_handoff" if handoff_started else None,
                options=None,
                knowledge_sources=0,
                search_strategy="direct",
                response_time_ms=int((time.time() - start_time) * 1000),
                handoff_started=handoff_started,
                handoff_id=handoff_id,
                booked=False,
                meeting_time_iso=None,
                event_id=None,
                lead_created=False,
                lead_id=None,
                rag_documents=None,
                sources=None
            )

            if idempotency_key:
                payload = dump_model(response_obj)
                await r_setex(f"response:{idempotency_key}", SESSION_TTL, json.dumps(payload))

            return response_obj

        # 2) Check if there are tool calls
        has_tool_calls = any(getattr(it, "type", None) == "function_call" for it in first_response.output)

        # 3) OPTIMIZATION: If no tools, parse and return immediately
        if not has_tool_calls:
            raw = extract_json_from_output(first_response)
            parsed = safe_parse_ai_json(raw)
            total_tokens = extract_usage_tokens(first_response)
            
            # Handle handoff logic if it happened via text (rare but possible)
            handoff_started = parsed.get("action") == "confirm_handoff"
            
            history.append({"role": "assistant", "content": parsed["response"]})
            await save_history(team_id, req.session_id, history)

            response_obj = AIResponseModel(
                response=parsed["response"],
                agent_name=agent.agent_name,
                intent=parsed.get("intent"),
                action=parsed.get("action"),
                options=parsed.get("options"),
                knowledge_sources=0,
                search_strategy="direct",
                response_time_ms=int((time.time() - start_time) * 1000),
                handoff_started=handoff_started,
                handoff_id=f"{req.widget_id}:{req.session_id}" if handoff_started else None,
                booked=False,
                meeting_time_iso=None,
                event_id=None,
                lead_created=False,
                lead_id=None,
                rag_documents=None,
                sources=None
            )

            if idempotency_key:
                payload = dump_model(response_obj)
                await r_setex(f"response:{idempotency_key}", SESSION_TTL, json.dumps(payload))

            await increment_daily_usage(team_id, ai_requests=1, ai_tokens=total_tokens)

            return response_obj

        # 4) Build running input list (only if tools were found)
        # Helper to convert SDK objects to dicts
        def as_dict(x):
            if hasattr(x, "model_dump"):
                return x.model_dump()
            if hasattr(x, "dict"):
                return x.dict()
            return x

        input_list = list(messages)
        # Convert SDK objects to dicts before appending
        input_list += [as_dict(o) for o in (first_response.output or [])]

        handoff_started = False
        handoff_id = None
        booked = False
        meeting_time_iso = None
        event_id = None
        lead_created = False
        lead_id = None
        knowledge_sources = 0
        rag_documents = None
        source_links: List[Dict[str, Any]] = []

        # 5) Execute tools, append tool outputs
        for item in first_response.output:
            if getattr(item, "type", None) == "function_call":
                try:
                    args = item.arguments
                    if isinstance(args, str): args = json.loads(args)

                    # FIX #6: Tool Idempotency with Normalization
                    result = None
                    if item.name == "google_book_event" and args.get("start_iso"):
                        norm_email = normalize_idempotency_key(args.get("attendee_email", ""))
                        norm_time = normalize_local_rfc3339(args.get("start_iso", ""))
                        book_key = f"book:{team_id}:{norm_email}:{norm_time}"
                        booked_before = await r_setnx(book_key, "1", 600)
                        if not booked_before:
                            result = {"error": "Booking already attempted for this email/time slot"}
                    
                    elif item.name == "hubspot_upsert" and args.get("email"):
                        norm_email = normalize_idempotency_key(args["email"])
                        hubspot_key = f"hubspot:{team_id}:{norm_email}"
                        processed_before = await r_setnx(hubspot_key, "1", 600)
                        if not processed_before:
                            result = {"error": "HubSpot update already attempted for this email"}
                        
                    elif item.name == "slack_notify_booking" and args.get("lead_id"):
                        slack_key = f"slack:{team_id}:{args['lead_id']}"
                        notified_before = await r_setnx(slack_key, "1", 600)
                        if not notified_before:
                            result = {"error": "Slack notification already sent for this lead"}

                    if result is None:
                        result = await execute_tool(item.name, args, team, team_id, user_tz)

                    # Append tool output to input_list (stateless pattern)
                    input_list.append({
                        "type": "function_call_output",
                        "call_id": item.call_id,
                        "output": json.dumps(result),
                    })

                    if result.get("escalated"):
                        handoff_started = True
                        handoff_id = f"{req.widget_id}:{req.session_id}"
                    
                    if "event" in result:
                        booked = True
                        meeting_time_iso = result.get("meeting_time_iso")
                        event_id = result["event"].get("id")
                    if "deal_id" in result:
                        lead_created = True
                        lead_id = result["deal_id"]
                    if "documents" in result or "help_articles" in result:
                        docs = result.get("documents") or []
                        help_articles = result.get("help_articles") or []
                        knowledge_sources = len(docs) + len(help_articles)
                        rag_documents = [*help_articles, *docs] if (docs or help_articles) else None
                        # Build trusted source links from Help Center articles
                        seen = set()
                        source_links = []
                        for article in help_articles:
                            title = article.get("title") or "Help article"
                            url = article.get("url")
                            key = url or title
                            if key in seen:
                                continue
                            seen.add(key)
                            source_links.append({"title": title, "url": url, "type": "help_center"})

                except Exception as e:
                    logger.error(f"Tool execution failed: {e}")
                    # Append error to input_list so model can handle it
                    input_list.append({
                        "type": "function_call_output",
                        "call_id": item.call_id,
                        "output": json.dumps({"error": str(e)}),
                    })

        # 6) Second call (still store false) using the expanded input_list
        # OPTIMIZATION: Set tool_choice="none" to prevent loops/hallucinations
        try:
            second_response = await async_client.responses.create(
                model=MODEL,
                input=input_list,
                tools=allowed_tools,
                tool_choice="none",  # Critical: Force final response
                store=False,
                timeout=OPENAI_TIMEOUT_SECONDS,
                safety_identifier=safety_identifier,
                metadata={"cid": correlation_id},
                text={
                    "format": {
                        "type": "json_schema",
                        "name": "ai_chat_response",
                        "strict": True,
                        "schema": get_response_schema()
                    }
                }
            )
            response = second_response
        except Exception as e:
            logger.warning(f"Second call failed: {e}")
            response = None
        total_tokens = extract_usage_tokens(first_response) + extract_usage_tokens(response)

        # Parse Final Response
        final_text = ""
        intent = None
        action = None
        options = None

        if response:
            raw_text = extract_json_from_output(response)
            parsed = safe_parse_ai_json(raw_text)
            final_text = parsed.get("response", "")
            intent = parsed.get("intent")
            action = parsed.get("action")
            options = parsed.get("options")

        # ⚠️ FALLBACK: If response is empty or None, provide a safe next step
        if not final_text:
            logger.warning("AI response empty, using fallback")
            final_text = "Got it! To proceed, please share your work email so I can confirm the booking."
            intent = "book_demo"
            action = "ask_email"
            options = None

        # Handle handoff messaging override
        if handoff_started:
            final_text = "Connecting you with a human agent now. One moment! 😊"
            intent = "handoff"
            action = "confirm_handoff"

        # Enforce no-sources gating for support intents
        try:
            support_intent = (req.intent == "support") or (detect_department_from_text(req.message) == "support")
            if support_intent and not handoff_started and not booked and (knowledge_sources or 0) == 0:
                final_text = "I couldn’t find a matching help article. Can you share a bit more detail so I can help or connect you with a human agent?"
                intent = "support"
                action = "ask_clarify"
                options = None
        except Exception as e:
            logger.warning(f"No-sources gating check failed: {e}")

        # Save History
        history.append({"role": "assistant", "content": final_text})
        await save_history(team_id, req.session_id, history)

        # 🔥 POST-BOOKING SLACK NOTIFICATION (Guaranteed)
        booked = booked or (action == "confirm_handoff" and "handoff" in intent)
        if booked and team.slack_access_token and team.slack_channel_id:
            lead_id_str = str(lead_id or "N/A")
            slack_key = f"slack:{team_id}:{lead_id_str}:{meeting_time_iso or 'handoff'}"
            first_notify = await r_setnx(slack_key, "1", 3600)  # Prevent duplicate
            
            if first_notify:
                try:
                    msg = (f":tada: *New Demo Booked!*\n"
                           f"Time: {meeting_time_iso or 'N/A'}\n"
                           f"Lead: https://app.adealo.com/leads/{lead_id_str}")
                    await slack_notify(team.slack_access_token, team.slack_channel_id, msg)
                except Exception as e:
                    logger.warning(f"Slack notify failed: {e}")

        # Cache Response
        response_obj = AIResponseModel(
            response=final_text,
            agent_name=agent.agent_name,
            intent=intent,
            action=action,
            options=options,
            knowledge_sources=knowledge_sources,
            search_strategy="rag" if rag_documents else "direct",
            response_time_ms=int((time.time() - start_time) * 1000),
            handoff_started=handoff_started,
            handoff_id=handoff_id,
            booked=booked,
            meeting_time_iso=meeting_time_iso,
            event_id=event_id,
            lead_created=lead_created,
            lead_id=lead_id,
            rag_documents=rag_documents,
            sources=source_links or None
        )

        await maybe_resolve_session(
            req.widget_id,
            req.session_id,
            booked=booked,
            action=action,
            handoff_started=handoff_started,
            reason="booking" if booked else "resolved"
        )

        if idempotency_key:
            payload = dump_model(response_obj)
            await r_setex(f"response:{idempotency_key}", SESSION_TTL, json.dumps(payload))

        await increment_daily_usage(team_id, ai_requests=1, ai_tokens=total_tokens)

        return response_obj

    finally:
        # ✅ FIX #3: Final lock release (for any exception path)
        if lock_acquired:
            await r_delete(inflight_key)

# ============================================================
# PROCESS MESSAGE STREAM (TEXT) - MAIN STREAMING ENDPOINT
# ============================================================

@app.post("/process-message-stream")
async def process_message_stream(req: ProcessMessageRequest, request: Request):
    correlation_id = hashlib.md5(f"{req.widget_id}:{req.session_id}:{req.message_id or time.time()}".encode()).hexdigest()[:16]
    logger = logging.LoggerAdapter(logging.getLogger("adealo"), {"cid": correlation_id})
    logger.info(f"Streaming message: widget_id={req.widget_id}, session_id={req.session_id}")

    raw_body = await request.body()
    request_timestamp = await authenticate_request(request, raw_body, logger)

    # ✅ FIX #3: Manage inflight lock in the endpoint
    inflight_key = f"inflight:{req.widget_id}:{req.session_id}"
    lock_acquired = False
    
    try:
        # Acquire lock
        ok = True
        if redis_available and redis_client:
            try:
                ok = await redis_client.set(inflight_key, "1", ex=INFLIGHT_LOCK_TTL, nx=True)
            except Exception as e:
                logger.warning(f"Redis inflight lock failed; proceeding without lock: {e}")
                ok = True
                lock_acquired = False
        if not ok:
            logger.warning(f"Concurrent request detected for session {req.session_id}")
            raise HTTPException(409, "Request already in progress for this session")
        if redis_available and ok:
            lock_acquired = True
        
        # Call logic (lock acquired inside)
        status, data, handoff_info = await process_request_logic(req, request_timestamp, raw_body, logger, is_streaming=True)
        
        # ✅ FIX #3: ALWAYS release lock at the end of successful execution
        if lock_acquired:
            await r_delete(inflight_key)

    finally:
        # ✅ FIX #3: Final lock release (for any exception path)
        if lock_acquired:
            await r_delete(inflight_key)

    if status in {"cached", "immediate"}:
        async def generate_immediate():
            yield "event: final\ndata: " + json.dumps(data) + "\n\n"

        return StreamingResponse(
            generate_immediate(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no"
            }
        )

    # Note: Lock is released before streaming starts; streaming is fire-and-forget.
    # If you need strict lock during streaming, you must refactor streaming to hold lock.
    
    async def generate_events():
        # Processing context
        team = data["team"]
        agent = data["agent"]
        team_id = data["team_id"]
        messages = data["messages"]
        history = data["history"]
        user_tz = data["user_tz"]
        allowed_tools = data["allowed_tools"]
        
        safety_identifier = hashlib.md5(f"{req.user_id}:{req.widget_id}".encode()).hexdigest()[:16]

        try:
            # PATH DETECTION: Check for tools non-streaming to detect intent
            check_kwargs = {
                "model": MODEL,
                "input": messages,
                "tools": allowed_tools,
                "tool_choice": "auto",
                "store": False,
                "timeout": OPENAI_TIMEOUT_SECONDS,
                "safety_identifier": safety_identifier,
                "metadata": {"cid": correlation_id}
            }
            
            first_check = await async_client.responses.create(**check_kwargs)
            
            tool_calls = []
            for item in first_check.output:
                if getattr(item, "type", None) == "function_call":
                    tool_calls.append({"name": item.name, "arguments": item.arguments, "id": item.call_id})

            if tool_calls:
                # PATH B: Tools Found -> Execute Tools, then Stream Response
                logger.info(f"Tools detected ({len(tool_calls)}), executing...")
                handoff_started = False
                booked = False
                meeting_time_iso = None
                event_id = None
                lead_created = False
                lead_id = None
                knowledge_sources = 0
                rag_documents = None
                source_links: List[Dict[str, Any]] = []

                # ============================================================
                # PATCH: OPTIMIZED STATELESS TOOL LOOP (STREAMING)
                # ============================================================
                
                # 1) Build running input_list
                # Helper to convert SDK objects to dicts
                def as_dict(x):
                    if hasattr(x, "model_dump"):
                        return x.model_dump()
                    if hasattr(x, "dict"):
                        return x.dict()
                    return x

                input_list = list(messages)
                # Convert SDK objects to dicts before appending
                input_list += [as_dict(o) for o in (first_check.output or [])]

                for call in tool_calls:
                    try:
                        args = call["arguments"]
                        if isinstance(args, str): args = json.loads(args)

                        result = None
                        # FIX #6: Tool Idempotency with Normalization
                        if call["name"] == "google_book_event" and args.get("start_iso"):
                            norm_email = normalize_idempotency_key(args.get("attendee_email", ""))
                            norm_time = normalize_local_rfc3339(args.get("start_iso", ""))
                            book_key = f"book:{team_id}:{norm_email}:{norm_time}"
                            booked_before = await r_setnx(book_key, "1", 600)
                            if not booked_before:
                                result = {"error": "Booking already attempted for this email/time slot"}
                        
                        elif call["name"] == "hubspot_upsert" and args.get("email"):
                            norm_email = normalize_idempotency_key(args["email"])
                            hubspot_key = f"hubspot:{team_id}:{norm_email}"
                            processed_before = await r_setnx(hubspot_key, "1", 600)
                            if not processed_before:
                                result = {"error": "HubSpot update already attempted for this email"}
                            
                        elif call["name"] == "slack_notify_booking" and args.get("lead_id"):
                            slack_key = f"slack:{team_id}:{args['lead_id']}"
                            notified_before = await r_setnx(slack_key, "1", 600)
                            if not notified_before:
                                result = {"error": "Slack notification already sent for this lead"}

                        if result is None:
                            result = await execute_tool(call["name"], args, team, team_id, user_tz)

                        # 2) Append tool output to input_list
                        input_list.append({
                            "type": "function_call_output",
                            "call_id": call["id"],
                            "output": json.dumps(result),
                        })

                        if result.get("escalated"):
                            handoff_started = True
                            yield "event: final\ndata: " + json.dumps({
                                'response': 'Connecting you with a human agent now. One moment! 😊',
                                'intent': 'handoff', 'action': 'confirm_handoff', 'options': None,
                                'handoff_started': True, 'handoff_id': f'{req.widget_id}:{req.session_id}'
                            }) + "\n\n"
                            history.append({"role": "assistant", "content": "Connecting you with a human agent now. One moment! 😊"})
                            await save_history(team_id, req.session_id, history)
                            await increment_daily_usage(team_id, ai_requests=1, ai_tokens=0)
                            return

                        if "event" in result:
                            booked = True
                            meeting_time_iso = result.get("meeting_time_iso")
                            event_id = result["event"].get("id")
                        if "deal_id" in result:
                            lead_created = True
                            lead_id = result["deal_id"]
                        if "documents" in result:
                            knowledge_sources = len(result["documents"] or [])
                            rag_documents = result.get("documents")
                        if "documents" in result or "help_articles" in result:
                            help_articles = result.get("help_articles") or []
                            seen = set()
                            source_links = []
                            for article in help_articles:
                                title = article.get("title") or "Help article"
                                url = article.get("url")
                                key = url or title
                                if key in seen:
                                    continue
                                seen.add(key)
                                source_links.append({"title": title, "url": url, "type": "help_center"})

                    except Exception as e:
                        logger.error(f"Tool error: {e}")
                        input_list.append({
                            "type": "function_call_output",
                            "call_id": call["id"],
                            "output": json.dumps({"error": str(e)}),
                        })

                # 3) Second call (Streaming) using expanded input_list
                # OPTIMIZATION: Set tool_choice="none"
                logger.info("Performing second model call (streaming)")
                try:
                    stream = await async_client.responses.create(
                        model=MODEL,
                        input=input_list,
                        tools=allowed_tools,
                        tool_choice="none",  # Critical: Force final response
                        store=False,
                        stream=True,
                        safety_identifier=safety_identifier,
                        metadata={"cid": correlation_id},
                        text={"format": {"type": "json_schema", "name": "ai_chat_response", "strict": True, "schema": get_response_schema()}}
                    )
                except Exception as e:
                    logger.error(f"Second stream failed: {e}")
                    yield "event: final\ndata: " + json.dumps({'response': 'Technical error occurred.'}) + "\n\n"
                    return

                final_accumulated_text = ""
                async for event in stream:
                    if event.type == "response.output_text.delta":
                        delta = event.delta
                        if delta:
                            final_accumulated_text += delta
                            yield "event: token\ndata: " + json.dumps({'text': delta}) + "\n\n"

                # Parse Final JSON (Safe Parse)
                parsed = safe_parse_ai_json(final_accumulated_text.strip())
                final_response = parsed.get("response", final_accumulated_text)
                intent = parsed.get("intent")
                action = parsed.get("action")
                intent = parsed.get("intent")
                action = parsed.get("action")
                options = parsed.get("options")

                # ⚠️ FALLBACK: If response is empty
                if not final_response:
                    final_response = "Got it! To proceed, please share your work email so I can confirm the booking."
                    intent = "book_demo"
                    action = "ask_email"

                # Enforce no-sources gating for support intents
                try:
                    support_intent = (req.intent == "support") or (detect_department_from_text(req.message) == "support")
                    if support_intent and not handoff_started and not booked and (knowledge_sources or 0) == 0:
                        final_response = "I couldn’t find a matching help article. Can you share a bit more detail so I can help or connect you with a human agent?"
                        intent = "support"
                        action = "ask_clarify"
                        options = None
                except Exception as e:
                    logger.warning(f"No-sources gating check failed: {e}")

                final_data = {
                    'response': final_response,
                    'intent': intent,
                    'action': action,
                    'options': options,
                    'handoff_started': handoff_started,
                    'booked': booked,
                    'meeting_time_iso': meeting_time_iso,
                    'event_id': event_id,
                    'lead_created': lead_created,
                    'lead_id': lead_id,
                    'sources': source_links or None
                }
                yield "event: final\ndata: " + json.dumps(final_data) + "\n\n"

                # 🔥 POST-BOOKING SLACK NOTIFICATION (Guaranteed)
                booked = booked or (action == "confirm_handoff" and "handoff" in intent)
                if booked and team.slack_access_token and team.slack_channel_id:
                    lead_id_str = str(lead_id or "N/A")
                    slack_key = f"slack:{team_id}:{lead_id_str}:{meeting_time_iso or 'handoff'}"
                    first_notify = await r_setnx(slack_key, "1", 3600)  # Prevent duplicate
                    
                    if first_notify:
                        try:
                            msg = (f":tada: *New Demo Booked!*\n"
                                   f"Time: {meeting_time_iso or 'N/A'}\n"
                                   f"Lead: https://app.adealo.com/leads/{lead_id_str}")
                            await slack_notify(team.slack_access_token, team.slack_channel_id, msg)
                        except Exception as e:
                            logger.warning(f"Slack notify failed: {e}")

                history.append({"role": "assistant", "content": final_response})
                await save_history(team_id, req.session_id, history)

                await maybe_resolve_session(
                    req.widget_id,
                    req.session_id,
                    booked=booked,
                    action=action,
                    handoff_started=handoff_started,
                    reason="booking" if booked else "resolved"
                )

                await increment_daily_usage(team_id, ai_requests=1, ai_tokens=0)

            else:
                # PATH A: No tools -> Stream directly with JSON Schema
                logger.info("No tools detected, streaming directly")
                
                stream = await async_client.responses.create(
                    model=MODEL,
                    input=messages,
                    tools=allowed_tools,
                    store=False,
                    stream=True,
                    safety_identifier=safety_identifier,
                    metadata={"cid": correlation_id},
                    text={"format": {"type": "json_schema", "name": "ai_chat_response", "strict": True, "schema": get_response_schema()}}
                )

                final_accumulated_text = ""
                async for event in stream:
                    if event.type == "response.output_text.delta":
                        delta = event.delta
                        if delta:
                            final_accumulated_text += delta
                            yield "event: token\ndata: " + json.dumps({'text': delta}) + "\n\n"
                
                # Parse Final JSON (Safe Parse)
                parsed = safe_parse_ai_json(final_accumulated_text.strip())
                final_response = parsed.get("response", final_accumulated_text)

                # ⚠️ FALLBACK: If response is empty
                if not final_response:
                    final_response = "Got it! To proceed, please share your work email so I can confirm the booking."

                # Enforce no-sources gating for support intents
                try:
                    handoff_started = False
                    booked = False
                    support_intent = (req.intent == "support") or (detect_department_from_text(req.message) == "support")
                    if support_intent and not handoff_started and not booked:
                        final_response = "I couldn’t find a matching help article. Can you share a bit more detail so I can help or connect you with a human agent?"
                        intent = "support"
                        action = "ask_clarify"
                except Exception as e:
                    logger.warning(f"No-sources gating check failed: {e}")

                structured = {
                    'response': final_response,
                    'intent': intent,
                    'action': action,
                    'options': None,
                    'handoff_started': False
                }
                yield "event: final\ndata: " + json.dumps(structured) + "\n\n"
                
                history.append({"role": "assistant", "content": final_response})
                await save_history(team_id, req.session_id, history)

                await maybe_resolve_session(
                    req.widget_id,
                    req.session_id,
                    booked=False,
                    action=action,
                    handoff_started=False,
                    reason="resolved"
                )

                await increment_daily_usage(team_id, ai_requests=1, ai_tokens=0)

        except Exception as e:
            logger.exception("Streaming logic error")
            yield "event: final\ndata: " + json.dumps({'response': 'I apologize, I encountered a technical issue.'}) + "\n\n"

    return StreamingResponse(
        generate_events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@app.post("/kb/health")
async def knowledge_health(request: Request):
    raw_body = await request.body()
    await authenticate_request(request, raw_body, log)
    payload = KnowledgeHealthRequest(**json.loads(raw_body))
    result = await rag_health_check(payload.team_id, payload.questions, top_k=payload.top_k or 5)
    return result

@app.post("/kb/search")
async def kb_search(request: Request):
    raw_body = await request.body()
    await authenticate_request(request, raw_body, log)
    payload = KBSearchRequest(**json.loads(raw_body))

    internal_caller = request.headers.get("x-internal-caller")
    if internal_caller != "firebase-functions":
        log.warning(f"KB search called without expected internal header: {internal_caller}")

    # Rate limit per team per minute bucket
    bucket = datetime.utcnow().strftime("%Y%m%d%H%M")
    rate_key = f"kb:search:team:{payload.team_id}:{bucket}"
    count = await r_incr(rate_key)
    if count == 1:
        await r_expire(rate_key, 60)
    if count > KB_RATE_LIMIT_PER_MINUTE:
        retry_after = max(1, 60 - datetime.utcnow().second)
        return JSONResponse(
            status_code=429,
            content={"documents": [], "kb_status": "rate_limited", "kb_cache": "miss"},
            headers={"Retry-After": str(retry_after)}
        )

    result = await search_kb(
        payload.team_id,
        payload.query,
        payload.top_k or 4,
        language=payload.language,
        filters=payload.filters
    )
    return result

# ============================================================
# HEALTH ENDPOINTS
# ============================================================

@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "timestamp": datetime.utcnow().isoformat(),
        "service": "adealo-ai-agent-ana",
        "version": "6.2.0"
    }

@app.get("/ready")
async def readiness_check():
    try:
        # Check Redis
        if redis_available:
            await redis_client.ping()

        # Check Pinecone (lazy check)
        if pine_index:
            await asyncio.to_thread(lambda: pine_index.describe_index_stats())

        return {"status": "ready", "timestamp": datetime.utcnow().isoformat()}
    except Exception as e:
        log.error(f"Readiness check failed: {e}")
        raise HTTPException(503, detail="Service not ready", headers={"Retry-After": "10"})
