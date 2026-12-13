##
## Talkup Project, 2026
## TalkUp.AI
## Runtime guardrails: refuse a role swap before the LLM, and replace a reply
## that slipped through and speaks as the candidate.
##

from __future__ import annotations

from .personas import is_role_inversion_attempt, looks_like_candidate_reply, refusal_line


def refusal_for_role_inversion(user_text: str | None, persona_id: str | None) -> str | None:
	if is_role_inversion_attempt(user_text):
		return refusal_line(persona_id)
	return None


def enforce_recruiter_role(response: str, persona_id: str | None) -> str:
	if looks_like_candidate_reply(response):
		return refusal_line(persona_id)
	return response
