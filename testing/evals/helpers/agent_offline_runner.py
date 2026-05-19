#!/usr/bin/env python3
"""
Offline AI conversation eval bridge.

This script runs scenario turns through the real FastAPI agent process_message
path while replacing external dependencies with deterministic fixtures.
It intentionally does not grade quality; Node eval code owns assertions/reporting.
"""

import asyncio
import json
import logging
import os
import sys
import time
import types
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional


ASSISTANT_ROOT = Path("/Users/junior/Documents/adealo-assistant")
if str(ASSISTANT_ROOT) not in sys.path:
    sys.path.insert(0, str(ASSISTANT_ROOT))

import main  # noqa: E402

ORIGINAL_CREATE_MODEL_RESPONSE = main.create_model_response


@dataclass
class FakeDoc:
    data: Dict[str, Any]
    exists: bool = True

    def to_dict(self):
        return self.data


class FakeWidgetCollection:
    def __init__(self, widget_data: Dict[str, Any]):
        self.widget_data = widget_data

    def document(self, _widget_id: str):
        return self

    def get(self):
        return FakeDoc(self.widget_data, exists=True)


class FakeFirestoreClient:
    def __init__(self, widget_data: Dict[str, Any]):
        self.widget_data = widget_data

    def collection(self, name: str):
        if name == "widgets":
            return FakeWidgetCollection(self.widget_data)
        raise AssertionError(f"unexpected collection access in eval: {name}")


class DummyRequest:
    headers = {"origin": "https://eval.adealo.local"}

    def __init__(self, body: bytes):
        self._body = body

    async def body(self) -> bytes:
        return self._body


class FakeModelResponse:
    def __init__(self, payload: Dict[str, Any], *, tool_call: Optional[Dict[str, Any]] = None):
        if tool_call:
            self.output_text = ""
            self.output = [
                types.SimpleNamespace(
                    type="function_call",
                    name=tool_call["name"],
                    arguments=json.dumps(tool_call.get("arguments") or {}),
                    call_id=tool_call.get("call_id") or "eval_tool_call_1",
                )
            ]
            self.usage = {"total_tokens": 0}
            return

        self.output_text = json.dumps(payload)
        self.output = [
            types.SimpleNamespace(
                type="message",
                content=[types.SimpleNamespace(type="output_text", text=self.output_text)],
            )
        ]
        self.usage = {"total_tokens": len(self.output_text.split())}


def make_team(company: Dict[str, Any]):
    hours = company.get("businessHours") or {}
    return main.TeamConfig(
        agent_name=company.get("agentName") or "Assistant",
        agent_personality=company.get("personality") or "helpful and direct",
        company_name=company.get("companyName") or "Test Company",
        company_description=company.get("description") or "",
        booking_buffer_hours=24,
        business_hours_start=int(hours.get("start") or 9),
        business_hours_end=int(hours.get("end") or 17),
        meeting_duration_minutes=30,
        handoff_settings={
            "enabled": True,
            "capture": {
                "enabled": True,
                "fields": {"email": True, "reason": True, "description": True},
                "emailRequired": True,
                "reasonRequired": True,
            },
        },
        defaultAgentId=company.get("agentId") or "eval_agent",
    )


def make_agent(company: Dict[str, Any]):
    team = make_team(company)
    return main.AgentConfig(
        id=company.get("agentId") or "eval_agent",
        teamId=company.get("teamId") or "eval_team",
        name=company.get("agentName") or "Assistant",
        agent_name=team.agent_name,
        agent_personality=team.agent_personality,
        company_name=team.company_name,
        company_description=team.company_description,
        booking_buffer_hours=team.booking_buffer_hours,
        business_hours_start=team.business_hours_start,
        business_hours_end=team.business_hours_end,
        meeting_duration_minutes=team.meeting_duration_minutes,
        handoff_settings=team.handoff_settings,
    )


def ensure_live_openai_client():
    api_key = (os.getenv("OPENAI_API_KEY") or "").strip()
    if not api_key:
        raise RuntimeError(
            "Live AI eval mode requires OPENAI_API_KEY in the environment. "
            "The default deterministic mode intentionally uses no OpenAI tokens."
        )
    main.OPENAI_API_KEY = api_key
    if main.async_client is None:
        main.async_client = main.AsyncOpenAI(
            api_key=api_key,
            http_client=main.DefaultAioHttpClient(),
            max_retries=2,
            timeout=main.OPENAI_TIMEOUT_SECONDS,
        )


def _usage_to_dict(usage: Any) -> Dict[str, Any]:
    if usage is None:
        return {}
    if hasattr(usage, "model_dump"):
        return usage.model_dump()
    if hasattr(usage, "dict"):
        return usage.dict()
    if isinstance(usage, dict):
        return usage
    return {
        key: getattr(usage, key)
        for key in ("input_tokens", "output_tokens", "total_tokens")
        if hasattr(usage, key)
    }


def _preview_model_input(value: Any) -> Any:
    if isinstance(value, list):
        return [_preview_model_input(item) for item in value[:8]]
    if isinstance(value, dict):
        return {
            key: _preview_model_input(raw)
            for key, raw in value.items()
            if key in {"type", "role", "name", "call_id", "status", "arguments", "output"}
        }
    return str(value)[:500]


def _capture_path(capture: Dict[str, Any], key: str, value: bool = True):
    capture.setdefault("liveAgentPath", {
        "routing": False,
        "retrieval": False,
        "modelCall": False,
        "toolLayer": False,
        "uiActionLayer": False,
    })
    capture["liveAgentPath"][key] = value


def install_patches(company: Dict[str, Any], scenario: Dict[str, Any], state: Dict[str, Any], history: List[Dict[str, Any]], turn: Dict[str, Any], capture: Dict[str, Any], *, live_ai: bool):
    routing = dict(company.get("routing") or {})
    mode = scenario.get("mode")
    if mode:
        routing["firstResponder"] = mode
        routing["aiState"] = "live" if mode != "human" else "off"

    widget_data = {
        "agentId": company.get("agentId") or "eval_agent",
        "base": {"teamId": company.get("teamId") or "eval_team"},
        "routing": routing,
    }
    _capture_path(capture, "routing", True)

    team_obj = make_team(company)
    agent_obj = make_agent(company)

    main.firestore_client = FakeFirestoreClient(widget_data)
    main.redis_available = False
    main.redis_client = None

    async def fake_load_team_cached(_team_id: str):
        return team_obj

    async def fake_load_agent_cached(_agent_id: str):
        return agent_obj

    async def fake_load_state(_team_id: str, _session_id: str):
        return dict(state)

    async def fake_save_state(_team_id: str, _session_id: str, next_state: Dict[str, Any]):
        state.clear()
        state.update(dict(next_state or {}))
        capture.setdefault("states", []).append(dict(state))

    async def fake_load_history(_team_id: str, _session_id: str):
        return list(history)

    async def fake_save_history(_team_id: str, _session_id: str, items: List[Dict[str, Any]]):
        history.clear()
        history.extend(list(items or []))
        capture.setdefault("histories", []).append(list(history))

    async def fake_authenticate_request(_request, _body, _logger):
        return int(time.time())

    async def fake_assert_widget_origin_allowed(**_kwargs):
        return None

    async def fake_moderate(*_args, **_kwargs):
        return None

    async def fake_check_ai_budget(*_args, **_kwargs):
        return {"allowed": True}

    async def fake_is_rate_limited(*_args, **_kwargs):
        return False

    model_call_count = {"value": 0}

    async def fake_create_model_response(**_kwargs):
        model_call_count["value"] += 1
        capture.setdefault("modelInputs", []).append(_kwargs.get("input"))
        capture.setdefault("modelNames", []).append(_kwargs.get("model") or getattr(main, "MODEL", None))
        if model_call_count["value"] == 1 and turn.get("mockKnowledge"):
            return FakeModelResponse(
                {},
                tool_call={
                    "name": "search_kb",
                    "arguments": {
                        "query": turn["user"],
                        "top_k": max(1, len(turn.get("mockKnowledge") or [])),
                    },
                },
            )
        capture["usedMockResponse"] = True
        return FakeModelResponse(turn.get("mockResponse") or {
            "text": "I do not have enough information to answer that.",
            "ui_action": "offer_choices",
            "options": [{"label": "Talk to human", "value": "talk_to_human"}],
        })

    async def live_create_model_response(**_kwargs):
        model_call_count["value"] += 1
        capture.setdefault("modelInputs", []).append(_kwargs.get("input"))
        capture.setdefault("modelNames", []).append(_kwargs.get("model") or getattr(main, "MODEL", None))
        try:
            response = await ORIGINAL_CREATE_MODEL_RESPONSE(**_kwargs)
            _capture_path(capture, "modelCall", True)
            capture.setdefault("modelUsages", []).append(_usage_to_dict(getattr(response, "usage", None)))
            return response
        except Exception as exc:
            capture.setdefault("modelErrors", []).append({
                "type": exc.__class__.__name__,
                "message": str(exc),
                "model": _kwargs.get("model") or getattr(main, "MODEL", None),
                "call": model_call_count["value"],
                "inputPreview": _preview_model_input(_kwargs.get("input")),
            })
            raise

    async def fake_execute_tool(name: str, args: Dict[str, Any], *_rest):
        _capture_path(capture, "toolLayer", True)
        result = dict((turn.get("mockToolResults") or {}).get(name) or {})
        if name == "search_kb":
            _capture_path(capture, "retrieval", True)
        if not result:
            if name == "search_kb":
                ids = set(turn.get("mockKnowledge") or [])
                docs = [item for item in (company.get("knowledge") or []) if item.get("id") in ids]
                capture.setdefault("kbSearches", []).append({
                    "teamId": company.get("teamId"),
                    "query": args.get("query") or turn["user"],
                    "topK": args.get("top_k") or max(1, len(docs)),
                    "results": docs,
                })
                result = {
                    "documents": [doc for doc in docs if doc.get("type") != "help_center"],
                    "help_articles": [doc for doc in docs if doc.get("type") == "help_center"],
                }
            elif name == "escalate_to_human":
                result = {"escalated": True}
            else:
                result = {}
        elif name == "search_kb":
            docs = list(result.get("documents") or []) + list(result.get("help_articles") or [])
            capture.setdefault("kbSearches", []).append({
                "teamId": company.get("teamId"),
                "query": args.get("query") or turn["user"],
                "topK": args.get("top_k") or len(docs),
                "results": docs,
                "error": result.get("error"),
            })
        capture.setdefault("toolCalls", []).append({"name": name, "args": dict(args or {}), "result": result})
        return result

    async def fake_increment_daily_usage(*_args, **_kwargs):
        return None

    async def fake_maybe_resolve(*_args, **_kwargs):
        return False

    async def fake_r_setnx(*_args, **_kwargs):
        return True

    async def fake_r_setex(*_args, **_kwargs):
        return True

    async def fake_r_delete(*_args, **_kwargs):
        return True

    async def fake_search_kb(team_id: str, query: str, top_k: int = 4):
        ids = set(turn.get("mockKnowledge") or [])
        docs = [item for item in (company.get("knowledge") or []) if item.get("id") in ids]
        _capture_path(capture, "retrieval", True)
        capture.setdefault("kbSearches", []).append({"teamId": team_id, "query": query, "topK": top_k, "results": docs})
        return {"documents": docs, "help_articles": [doc for doc in docs if doc.get("type") == "help_center"]}

    main.load_team_cached = fake_load_team_cached
    main.load_agent_cached = fake_load_agent_cached
    main.load_state = fake_load_state
    main.save_state = fake_save_state
    main.load_history = fake_load_history
    main.save_history = fake_save_history
    main.authenticate_request = fake_authenticate_request
    main.assert_widget_origin_allowed = fake_assert_widget_origin_allowed
    main.extract_origin = lambda *_args, **_kwargs: "https://eval.adealo.local"
    main.moderate = fake_moderate
    main.check_ai_budget = fake_check_ai_budget
    main.is_rate_limited = fake_is_rate_limited
    if live_ai:
        ensure_live_openai_client()
        main.create_model_response = live_create_model_response
    else:
        main.create_model_response = fake_create_model_response
    main.execute_tool = fake_execute_tool
    main.increment_daily_usage = fake_increment_daily_usage
    main.maybe_resolve_session = fake_maybe_resolve
    main.r_setnx = fake_r_setnx
    main.r_setex = fake_r_setex
    main.r_delete = fake_r_delete
    main.search_kb = fake_search_kb


async def run_eval(payload: Dict[str, Any]) -> Dict[str, Any]:
    company = payload["company"]
    scenario = payload["scenario"]
    live_ai = bool(payload.get("liveAi"))
    kb_source = payload.get("kbSource") or "fixture"
    run_id = payload.get("runId")
    state: Dict[str, Any] = {
        "intro_disclosed": True,
        "ai_disclosed": True,
        "selected_lane": None,
    }
    history: List[Dict[str, Any]] = []
    turns = []

    for index, turn in enumerate(scenario.get("conversation") or []):
        capture: Dict[str, Any] = {}
        install_patches(company, scenario, state, history, turn, capture, live_ai=live_ai)

        request_payload = {
            "widget_id": company.get("widgetId") or f"eval_widget_{company['id']}",
            "session_id": f"eval_session_{scenario['id']}",
            "agent_id": company.get("agentId") or f"eval_agent_{company['id']}",
            "message_id": f"{scenario['id']}_turn_{index + 1}",
            "message": turn["user"],
            "user_id": "eval_visitor",
            "conversation_id": f"{company['id']}_{scenario['id']}",
            "event_type": turn.get("eventType") or "post_greeting_user_message",
            "selected_lane": turn.get("selectedLane"),
            "phase_at_request": turn.get("phaseAtRequest") or "active_ai",
            "request_id": f"eval_req_{scenario['id']}_{index + 1}",
        }

        started = time.time()
        req = main.ProcessMessageRequest(**request_payload)
        raw_body = json.dumps(request_payload).encode("utf-8")
        response = await main.process_message(req, DummyRequest(raw_body))
        latency_ms = int((time.time() - started) * 1000)
        response_data = response.model_dump() if hasattr(response, "model_dump") else response.dict()
        if response_data.get("ui_action") or response_data.get("action"):
            _capture_path(capture, "uiActionLayer", True)

        kb_sources_by_id: Dict[str, Dict[str, Any]] = {}
        for search in capture.get("kbSearches") or []:
            for item in search.get("results") or []:
                item_id = item.get("id") or item.get("title")
                if item_id:
                    kb_sources_by_id[item_id] = item

        turns.append({
            "index": index + 1,
            "user": turn["user"],
            "expect": turn.get("expect") or {},
            "response": response_data,
            "latencyMs": latency_ms,
            "toolCalls": capture.get("toolCalls") or [],
            "uiAction": response_data.get("ui_action") or response_data.get("action"),
            "kbSources": list(kb_sources_by_id.values()),
            "kbSearches": capture.get("kbSearches") or [],
            "state": dict(state),
            "modelUsages": capture.get("modelUsages") or [],
            "modelErrors": capture.get("modelErrors") or [],
            "agentModel": (capture.get("modelNames") or [getattr(main, "MODEL", None)])[-1],
            "modelProvider": "openai" if live_ai else "mock",
            "assistantSource": "mock_response" if capture.get("usedMockResponse") else ("live_model" if capture.get("modelUsages") else "no_model_path"),
            "usedMockResponse": bool(capture.get("usedMockResponse")),
            "liveAgentPath": capture.get("liveAgentPath") or {
                "routing": False,
                "retrieval": False,
                "modelCall": False,
                "toolLayer": False,
                "uiActionLayer": False,
            },
        })

    return {
        "scenarioId": scenario["id"],
        "companyFixture": company["id"],
        "mode": scenario.get("mode"),
        "liveAi": live_ai,
        "kbSource": kb_source,
        "runId": run_id,
        "turns": turns,
    }


def main_cli():
    if len(sys.argv) != 2:
        raise SystemExit("usage: agent_offline_runner.py <payload.json>")
    payload = json.loads(Path(sys.argv[1]).read_text())
    result = asyncio.run(run_eval(payload))
    print(json.dumps(result))


if __name__ == "__main__":
    logging.basicConfig(level=logging.ERROR)
    main_cli()
