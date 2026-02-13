import asyncio
import hashlib
import json
import os
import re
import time
from collections import OrderedDict
from typing import Any, Dict, List, Optional, Tuple

# Shared KB retrieval module

_async_client = None
_pine_index = None
_logger = None
_redis_get = None
_redis_setex = None

_rerank_enabled = os.getenv("RERANK_ENABLED", "true").lower() == "true"
_rerank_candidates = int(os.getenv("RERANK_CANDIDATES", "20"))
_rerank_top_k = int(os.getenv("RERANK_TOP_K", "4"))
_embedding_model = os.getenv("RAG_EMBEDDING_MODEL", "text-embedding-3-small")
_rerank_model = os.getenv("OPENAI_RERANK_MODEL", os.getenv("OPENAI_MODEL", "gpt-5.2"))

_cache_ttl = int(os.getenv("KB_CACHE_TTL_SECONDS", "60"))
_cache_max_keys = int(os.getenv("CACHE_MAX_KEYS", "5000"))
_kb_casefold = os.getenv("KB_CASEFOLD", "false").lower() == "true"

_kb_total_budget_ms = int(os.getenv("KB_TOTAL_BUDGET_MS", "1200"))
_pinecone_budget_ms = int(os.getenv("KB_PINECONE_BUDGET_MS", "800"))
_rerank_budget_ms = int(os.getenv("KB_RERANK_BUDGET_MS", "400"))

_local_cache: "OrderedDict[str, Tuple[float, Dict[str, Any]]]" = OrderedDict()
_cache_lock = asyncio.Lock()


def configure_kb_retrieval(
    async_client,
    pine_index,
    logger=None,
    redis_get=None,
    redis_setex=None,
    rerank_enabled: Optional[bool] = None,
    rerank_candidates: Optional[int] = None,
    rerank_top_k: Optional[int] = None,
    embedding_model: Optional[str] = None,
    rerank_model: Optional[str] = None,
    cache_ttl: Optional[int] = None,
    cache_max_keys: Optional[int] = None,
    kb_casefold: Optional[bool] = None,
    kb_total_budget_ms: Optional[int] = None,
    pinecone_budget_ms: Optional[int] = None,
    rerank_budget_ms: Optional[int] = None,
):
    global _async_client, _pine_index, _logger, _redis_get, _redis_setex
    global _rerank_enabled, _rerank_candidates, _rerank_top_k, _embedding_model, _rerank_model
    global _cache_ttl, _cache_max_keys, _kb_casefold
    global _kb_total_budget_ms, _pinecone_budget_ms, _rerank_budget_ms

    _async_client = async_client
    _pine_index = pine_index
    _logger = logger
    _redis_get = redis_get
    _redis_setex = redis_setex

    if rerank_enabled is not None:
        _rerank_enabled = rerank_enabled
    if rerank_candidates is not None:
        _rerank_candidates = rerank_candidates
    if rerank_top_k is not None:
        _rerank_top_k = rerank_top_k
    if embedding_model is not None:
        _embedding_model = embedding_model
    if rerank_model is not None:
        _rerank_model = rerank_model
    if cache_ttl is not None:
        _cache_ttl = cache_ttl
    if cache_max_keys is not None:
        _cache_max_keys = cache_max_keys
    if kb_casefold is not None:
        _kb_casefold = kb_casefold
    if kb_total_budget_ms is not None:
        _kb_total_budget_ms = kb_total_budget_ms
    if pinecone_budget_ms is not None:
        _pinecone_budget_ms = pinecone_budget_ms
    if rerank_budget_ms is not None:
        _rerank_budget_ms = rerank_budget_ms


def _log(level: str, msg: str):
    if not _logger:
        return
    try:
        getattr(_logger, level)(msg)
    except Exception:
        pass


def normalize_query(query: str) -> str:
    q = " ".join((query or "").strip().split())
    q = re.sub(r"[.,?!;:]+$", "", q)
    if _kb_casefold:
        q = q.casefold()
    return q


def _stable_json_hash(value: Dict[str, Any]) -> str:
    raw = json.dumps(value or {}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()


def _cache_key(team_id: str, query_norm: str, top_k: int, language: Optional[str], filters_hash: str) -> str:
    query_hash = hashlib.md5(query_norm.encode()).hexdigest()
    lang = language or ""
    return f"rag:{team_id}:{_embedding_model}:{query_hash}:{top_k}:{_rerank_enabled}:{_rerank_candidates}:{filters_hash}:{lang}"


async def _get_local_cache(key: str) -> Optional[Dict[str, Any]]:
    now = time.time()
    async with _cache_lock:
        entry = _local_cache.get(key)
        if not entry:
            return None
        expires_at, payload = entry
        if expires_at < now:
            _local_cache.pop(key, None)
            return None
        _local_cache.move_to_end(key)
        return payload


async def _set_local_cache(key: str, payload: Dict[str, Any]) -> None:
    now = time.time()
    async with _cache_lock:
        _local_cache[key] = (now + _cache_ttl, payload)
        _local_cache.move_to_end(key)
        while len(_local_cache) > _cache_max_keys:
            _local_cache.popitem(last=False)


async def _get_cache(key: str) -> Tuple[Optional[Dict[str, Any]], str]:
    local = await _get_local_cache(key)
    if local:
        return local, "hit"

    if _redis_get:
        try:
            cached = await _redis_get(key)
            if cached:
                payload = json.loads(cached)
                await _set_local_cache(key, payload)
                return payload, "hit"
        except Exception as e:
            _log("warning", f"KB cache get failed: {e}")

    return None, "miss"


async def _set_cache(key: str, payload: Dict[str, Any]) -> None:
    await _set_local_cache(key, payload)
    if _redis_setex:
        try:
            await _redis_setex(key, _cache_ttl, json.dumps(payload))
        except Exception as e:
            _log("warning", f"KB cache set failed: {e}")


async def _rerank_documents(query: str, docs: List[Dict[str, Any]], top_k: int, timeout_s: float) -> List[Dict[str, Any]]:
    if not docs or len(docs) <= top_k or not _rerank_enabled:
        return docs[:top_k]

    items = []
    for doc in docs:
        snippet = (doc.get("text") or "")[:800]
        items.append({"id": doc.get("id"), "text": snippet})

    async def _call_rerank():
        return await _async_client.responses.create(
            model=_rerank_model,
            input=[
                {
                    "role": "system",
                    "content": "Re-rank the items by relevance to the query. Return JSON: {\"order\": [\"id1\", ...] }"
                },
                {
                    "role": "user",
                    "content": json.dumps({"query": query, "items": items})
                }
            ],
            text={
                "format": {
                    "type": "json_schema",
                    "name": "rerank_result",
                    "strict": True,
                    "schema": {
                        "type": "object",
                        "properties": {
                            "order": {
                                "type": "array",
                                "items": {"type": "string"}
                            }
                        },
                        "required": ["order"],
                        "additionalProperties": False
                    }
                }
            }
        )

    rerank_response = await asyncio.wait_for(_call_rerank(), timeout=timeout_s)
    raw = rerank_response.output_text or ""
    parsed = json.loads(raw) if raw else {}
    order = parsed.get("order") or []
    doc_map = {doc.get("id"): doc for doc in docs if doc.get("id")}
    reranked = [doc_map[doc_id] for doc_id in order if doc_id in doc_map]
    if len(reranked) >= top_k:
        return reranked[:top_k]
    for doc in docs:
        if doc not in reranked:
            reranked.append(doc)
        if len(reranked) >= top_k:
            break
    return reranked


async def search_kb(
    team_id: str,
    query: str,
    top_k: int = 4,
    language: Optional[str] = None,
    filters: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    if not query or not query.strip():
        return {"documents": [], "kb_status": "error", "kb_cache": "miss"}

    if not _pine_index or not _async_client:
        _log("warning", "KB retrieval not configured")
        return {"documents": [], "kb_status": "error", "kb_cache": "miss"}

    query_norm = normalize_query(query)
    if len(query_norm) < 3:
        return {"documents": [], "kb_status": "ok", "kb_cache": "miss"}

    filters_hash = _stable_json_hash(filters or {})
    cache_key = _cache_key(team_id, query_norm, top_k, language, filters_hash)

    cached, cache_status = await _get_cache(cache_key)
    if cached:
        cached["kb_cache"] = cache_status
        return cached

    start = time.monotonic()
    total_budget_s = _kb_total_budget_ms / 1000.0
    pine_timeout_s = min(_pinecone_budget_ms / 1000.0, total_budget_s)

    async def _embed_and_query():
        emb = (
            await _async_client.embeddings.create(
                model=_embedding_model,
                input=query_norm
            )
        ).data[0].embedding
        candidate_k = max(top_k, _rerank_candidates) if _rerank_enabled else top_k
        return await asyncio.to_thread(
            lambda: _pine_index.query(
                vector=emb,
                top_k=candidate_k,
                namespace=team_id,
                include_metadata=True
            )
        )

    try:
        results = await asyncio.wait_for(_embed_and_query(), timeout=pine_timeout_s)
    except asyncio.TimeoutError:
        return {"documents": [], "kb_status": "timeout", "kb_cache": cache_status}
    except Exception as e:
        _log("warning", f"KB pinecone error: {e}")
        return {"documents": [], "kb_status": "error", "kb_cache": cache_status}

    docs: List[Dict[str, Any]] = []
    for match in results.matches:
        metadata = match.metadata or {}
        doc_id = metadata.get("upload_id") or metadata.get("doc_id") or metadata.get("filename") or match.id
        docs.append({
            "id": match.id,
            "chunk_id": match.id,
            "doc_id": doc_id,
            "score": match.score,
            "text": metadata.get("text", ""),
            "source": metadata.get("filename") or metadata.get("source"),
            "doc_type": metadata.get("docType"),
            "product_area": metadata.get("productArea"),
            "language": metadata.get("language"),
            "updated_at": metadata.get("updated_at"),
            "upload_id": metadata.get("upload_id") or metadata.get("uploadId"),
        })

    kb_status = "ok"
    if _rerank_enabled:
        elapsed = time.monotonic() - start
        remaining = max(0.0, total_budget_s - elapsed)
        rerank_timeout_s = min(_rerank_budget_ms / 1000.0, remaining)
        if rerank_timeout_s <= 0.0:
            kb_status = "partial"
        else:
            try:
                docs = await _rerank_documents(query_norm, docs, top_k, rerank_timeout_s)
            except asyncio.TimeoutError:
                kb_status = "partial"
            except Exception as e:
                _log("warning", f"KB rerank failed: {e}")
                kb_status = "partial"
    else:
        docs = docs[:top_k]

    payload = {"documents": docs[:top_k], "kb_status": kb_status}
    if kb_status in ("ok", "partial"):
        await _set_cache(cache_key, payload)

    payload["kb_cache"] = cache_status
    return payload

