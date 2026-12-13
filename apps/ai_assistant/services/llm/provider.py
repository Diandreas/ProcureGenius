"""
Fournisseur LLM bas niveau (Mistral AI).

Encapsule UNIQUEMENT l'appel au modèle : initialisation du client (compatible
plusieurs versions du SDK mistralai), appel `chat.complete` protégé par le retry +
circuit breaker existant (apps/ai_assistant/resilience.py), et normalisation de la
réponse en un dict simple et stable.

Cette couche ne connaît NI les outils métier NI l'orchestration : elle reçoit des
`messages` (+ éventuellement des `tools`) et renvoie le contenu, les tool_calls
parsés et l'usage. L'Orchestrator s'appuie dessus pour ses deux appels (récupération
puis synthèse).
"""
from __future__ import annotations

import json
import logging
import os
from typing import Any, Dict, List, Optional

from django.conf import settings

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "mistral-large-latest"
# Modèle du CHAT (orchestrateur). mistral-large-latest est devenu un modèle de
# raisonnement : ses « thinking tokens » invisibles faisaient attendre 15-20 s
# une réponse de 250 tokens (mesuré : 2 126 tokens générés pour la synthèse
# « factures en retard »). mistral-medium-latest donne la même réponse en 2-5 s.
# Surcharge : settings/env MISTRAL_CHAT_MODEL (ex. remettre mistral-large-latest).
DEFAULT_CHAT_MODEL = "mistral-medium-latest"
# Délai maximal d'un appel HTTP Mistral (ms) : sans lui, un appel bloqué tenait
# le worker jusqu'au timeout gunicorn/nginx.
DEFAULT_TIMEOUT_MS = 30000
# Paramètres de génération du chat : réponses factuelles et courtes.
DEFAULT_TEMPERATURE = 0.3
DEFAULT_MAX_TOKENS = 1500
# Tentatives supplémentaires sur erreur transitoire (429/5xx/timeout) : une
# seule en interactif (l'utilisateur attend), puis le modèle de repli.
DEFAULT_MAX_RETRIES = 1


def _setting(name, default=None):
    value = getattr(settings, name, None)
    if value in (None, ""):
        value = os.getenv(name)
    return default if value in (None, "") else value


def chat_model() -> str:
    return str(_setting("MISTRAL_CHAT_MODEL", DEFAULT_CHAT_MODEL))
# Modèle de repli si le modèle principal est indisponible (surcharge de l'API,
# erreur non-retriable...). Moins capable mais garde le service debout.
DEFAULT_FALLBACK_MODEL = "mistral-small-latest"


def _as_text(content) -> str:
    """Contenu Mistral -> texte.

    Selon le modèle, le contenu (complet ou fragment de stream) arrive en
    chaîne OU en liste de morceaux ({type: "thinking"}, {type: "text", text}).
    Une liste faisait planter "".join(...) en fin de réponse : l'écran
    affichait « erreur » alors que la réponse était déjà là. On garde le
    texte, on écarte la réflexion interne du modèle.
    """
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, (list, tuple)):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
                continue
            kind = item.get("type") if isinstance(item, dict) else getattr(item, "type", None)
            if kind in ("thinking", "reasoning"):
                continue
            text = item.get("text") if isinstance(item, dict) else getattr(item, "text", None)
            if isinstance(text, str):
                parts.append(text)
        return "".join(parts)
    text = getattr(content, "text", None)
    return text if isinstance(text, str) else ""


def _fallback_model() -> Optional[str]:
    from django.conf import settings
    model = getattr(settings, "MISTRAL_FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL)
    return model or None


def _build_client(api_key: str, timeout_ms: Optional[int] = None):
    """Instancie le client Mistral en tolérant les variations de packaging du SDK."""
    kwargs = {"api_key": api_key}
    if timeout_ms:
        kwargs["timeout_ms"] = int(timeout_ms)
    try:
        from mistralai.client import Mistral
        try:
            return Mistral(**kwargs)
        except TypeError:  # SDK sans timeout_ms
            return Mistral(api_key=api_key)
    except ImportError:
        pass
    try:
        from mistralai import Mistral
        try:
            return Mistral(**kwargs)
        except TypeError:
            return Mistral(api_key=api_key)
    except ImportError:
        # Anciennes versions (v0.x)
        from mistralai.client import MistralClient
        return MistralClient(api_key=api_key)


class MistralProvider:
    """Appel LLM Mistral normalisé, résilient et sans logique métier."""

    def __init__(self, model: Optional[str] = None, api_key: Optional[str] = None):
        key = api_key or getattr(settings, "MISTRAL_API_KEY", None) or os.getenv("MISTRAL_API_KEY")
        if not key:
            raise ValueError("MISTRAL_API_KEY not configured")
        self.timeout_ms = int(_setting("MISTRAL_TIMEOUT_MS", DEFAULT_TIMEOUT_MS))
        self.client = _build_client(key, self.timeout_ms)
        self.model = model or chat_model()
        self.max_retries = int(_setting("MISTRAL_MAX_RETRIES", DEFAULT_MAX_RETRIES))
        # Optionnel : effort de raisonnement (modèles de raisonnement uniquement,
        # ex. 'low' pour mistral-large-latest). Vide = paramètre non envoyé.
        self.reasoning_effort = _setting("MISTRAL_REASONING_EFFORT", None)
        # Clé de cache de préfixe : le prompt système et les schémas d'outils
        # sont identiques d'un appel à l'autre (le contexte dynamique est en fin
        # de prompt), Mistral peut donc réutiliser le préfixe calculé.
        self.prompt_cache_key = _setting("MISTRAL_PROMPT_CACHE_KEY", "procura-chat-v1")

    def _extra_kwargs(self) -> Dict[str, Any]:
        extra: Dict[str, Any] = {}
        if self.reasoning_effort:
            extra["reasoning_effort"] = self.reasoning_effort
        if self.prompt_cache_key:
            extra["prompt_cache_key"] = self.prompt_cache_key
        return extra

    # ------------------------------------------------------------------ public
    def complete(
        self,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: str = "auto",
        temperature: float = DEFAULT_TEMPERATURE,
        max_tokens: int = DEFAULT_MAX_TOKENS,
    ) -> Dict[str, Any]:
        """Un appel LLM. Retourne un dict normalisé.

        Forme du retour :
            {
              'success': bool,
              'content': str,                 # texte (peut être vide si tool_calls)
              'tool_calls': list | None,      # [{'id','function','arguments'(dict)}]
              'finish_reason': str | None,
              'usage': {'prompt_tokens','completion_tokens','total_tokens'},
              'circuit_open': bool,           # True si le circuit breaker a coupé
              'error': str | None,
            }
        """
        from apps.ai_assistant.resilience import retry_with_backoff

        extra = self._extra_kwargs()

        @retry_with_backoff(max_retries=self.max_retries)
        def _call(model):
            kwargs = dict(
                model=model,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            if tools:
                kwargs["tools"] = tools
                kwargs["tool_choice"] = tool_choice
            if model == self.model:
                kwargs.update(extra)
            return self.client.chat.complete(**kwargs)

        try:
            response = _call(self.model)
        except Exception as exc:  # pragma: no cover - robustesse runtime
            # Pas de traceback complet : les exceptions du SDK peuvent contenir
            # la requête (en-têtes compris) ; le type + message suffit.
            logger.error("Erreur LLM Mistral (%s) : %s: %s", self.model, type(exc).__name__, str(exc)[:300])
            # Dernier recours : un essai unique sur le modèle de repli avant de
            # renvoyer une erreur (dégradation gracieuse plutôt que panne).
            fallback = _fallback_model()
            if fallback and fallback != self.model:
                logger.warning("Bascule sur le modèle de repli %s", fallback)
                try:
                    response = _call(fallback)
                except Exception as fb_exc:
                    logger.error("Modèle de repli %s également en échec : %s", fallback, fb_exc)
                    return self._empty_result(success=False, error=str(exc))
                if response is None:
                    return self._empty_result(success=True, circuit_open=True)
            else:
                return self._empty_result(success=False, error=str(exc))

        # Circuit breaker ouvert -> le décorateur renvoie None
        if response is None:
            return self._empty_result(success=True, circuit_open=True)

        return self._normalize(response)

    def stream(
        self,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: str = "auto",
        temperature: float = DEFAULT_TEMPERATURE,
        max_tokens: int = DEFAULT_MAX_TOKENS,
    ):
        """Un appel LLM en streaming. Générateur d'événements normalisés.

        Yields :
            {'type': 'delta', 'content': str}   # fragment de texte, au fil de l'eau
            {'type': 'final', ...}              # TOUJOURS émis en dernier ; même
                                                # forme que le retour de complete(),
                                                # + 'arguments_json' (string brute)
                                                # dans chaque tool_call pour pouvoir
                                                # renvoyer le message assistant tel
                                                # quel à l'API.
        """
        from apps.ai_assistant.resilience import (
            _check_circuit_breaker, _record_failure, _record_success,
        )

        if not _check_circuit_breaker():
            yield {"type": "final", **self._empty_result(success=True, circuit_open=True)}
            return

        stream_fn = getattr(self.client.chat, "stream", None)
        if stream_fn is None:
            # SDK ancien sans streaming : on dégrade en un appel bloquant.
            result = self.complete(messages, tools=tools, tool_choice=tool_choice,
                                   temperature=temperature, max_tokens=max_tokens)
            if result.get("content"):
                yield {"type": "delta", "content": result["content"]}
            yield {"type": "final", **result}
            return

        kwargs = dict(model=self.model, messages=messages,
                      temperature=temperature, max_tokens=max_tokens)
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = tool_choice
        kwargs.update(self._extra_kwargs())

        content_parts: List[str] = []
        raw_tool_calls: Dict[int, Dict[str, Any]] = {}
        usage = {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
        finish_reason = None

        try:
            for event in stream_fn(**kwargs):
                chunk = getattr(event, "data", event)
                choices = getattr(chunk, "choices", None)
                if choices:
                    delta = choices[0].delta
                    text = _as_text(getattr(delta, "content", None))
                    if text:
                        content_parts.append(text)
                        yield {"type": "delta", "content": text}
                    for tc in (getattr(delta, "tool_calls", None) or []):
                        idx = getattr(tc, "index", None)
                        if idx is None:
                            idx = len(raw_tool_calls)
                        slot = raw_tool_calls.setdefault(idx, {"id": None, "name": "", "arguments": ""})
                        if getattr(tc, "id", None):
                            slot["id"] = tc.id
                        fn = getattr(tc, "function", None)
                        if fn is not None:
                            if getattr(fn, "name", None):
                                slot["name"] = fn.name
                            args = getattr(fn, "arguments", None)
                            if args:
                                slot["arguments"] += args if isinstance(args, str) else json.dumps(args)
                    if choices[0].finish_reason:
                        finish_reason = choices[0].finish_reason
                if getattr(chunk, "usage", None):
                    usage = {
                        "prompt_tokens": getattr(chunk.usage, "prompt_tokens", 0) or 0,
                        "completion_tokens": getattr(chunk.usage, "completion_tokens", 0) or 0,
                        "total_tokens": getattr(chunk.usage, "total_tokens", 0) or 0,
                    }
            _record_success()
        except Exception as exc:  # pragma: no cover - robustesse runtime
            _record_failure()
            logger.error("Erreur LLM Mistral (stream, %s) : %s: %s", self.model, type(exc).__name__, str(exc)[:300])
            # Rien n'a encore été émis : on peut dégrader en un appel bloquant
            # (complete() bascule lui-même sur le modèle de repli si besoin).
            if not content_parts and not raw_tool_calls:
                logger.warning("Stream en échec avant le premier fragment : repli en mode bloquant.")
                result = self.complete(messages, tools=tools, tool_choice=tool_choice,
                                       temperature=temperature, max_tokens=max_tokens)
                if result.get("success") and result.get("content"):
                    yield {"type": "delta", "content": result["content"]}
                if result.get("tool_calls"):
                    for tc in result["tool_calls"]:
                        tc.setdefault("arguments_json", json.dumps(tc.get("arguments", {})))
                yield {"type": "final", **result}
                return
            yield {
                "type": "final", "success": False, "content": "".join(content_parts),
                "tool_calls": None, "finish_reason": None, "usage": usage,
                "circuit_open": False, "error": str(exc),
            }
            return

        tool_calls = None
        if raw_tool_calls:
            tool_calls = []
            for idx in sorted(raw_tool_calls):
                slot = raw_tool_calls[idx]
                if not slot["name"]:
                    continue
                arguments: Dict[str, Any] = {}
                if slot["arguments"]:
                    try:
                        parsed = json.loads(slot["arguments"])
                        arguments = parsed if isinstance(parsed, dict) else {}
                    except json.JSONDecodeError as exc:
                        logger.warning("Arguments tool_call (stream) non parsables : %s", exc)
                tool_calls.append({
                    "id": slot["id"],
                    "function": slot["name"],
                    "arguments": arguments,
                    "arguments_json": slot["arguments"] or "{}",
                })
            tool_calls = tool_calls or None

        yield {
            "type": "final", "success": True, "content": "".join(content_parts),
            "tool_calls": tool_calls, "finish_reason": finish_reason, "usage": usage,
            "circuit_open": False, "error": None,
        }

    # ----------------------------------------------------------------- helpers
    @staticmethod
    def _empty_result(success: bool, circuit_open: bool = False, error: Optional[str] = None) -> Dict[str, Any]:
        return {
            "success": success,
            "content": "",
            "tool_calls": None,
            "finish_reason": None,
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            "circuit_open": circuit_open,
            "error": error,
        }

    def _normalize(self, response) -> Dict[str, Any]:
        choice = response.choices[0]
        msg = choice.message

        usage = {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
        if getattr(response, "usage", None):
            usage = {
                "prompt_tokens": getattr(response.usage, "prompt_tokens", 0) or 0,
                "completion_tokens": getattr(response.usage, "completion_tokens", 0) or 0,
                "total_tokens": getattr(response.usage, "total_tokens", 0) or 0,
            }

        tool_calls = None
        if getattr(msg, "tool_calls", None):
            tool_calls = []
            for tc in msg.tool_calls:
                try:
                    arguments: Dict[str, Any] = {}
                    raw = getattr(tc.function, "arguments", None)
                    if raw:
                        try:
                            arguments = json.loads(raw) if isinstance(raw, str) else raw
                        except json.JSONDecodeError as exc:
                            logger.warning("Arguments tool_call non parsables : %s", exc)
                            arguments = {}
                    tool_calls.append({
                        "id": getattr(tc, "id", None),
                        "function": tc.function.name,
                        "arguments": arguments if isinstance(arguments, dict) else {},
                    })
                except Exception as exc:  # pragma: no cover
                    logger.error("tool_call ignoré (parsing) : %s", exc)
                    continue

        return {
            "success": True,
            "content": _as_text(msg.content),
            "tool_calls": tool_calls,
            "finish_reason": choice.finish_reason,
            "usage": usage,
            "circuit_open": False,
            "error": None,
        }
