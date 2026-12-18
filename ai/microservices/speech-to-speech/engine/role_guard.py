##
## Talkup Project, 2026
## TalkUp.AI
## Runtime guardrails: refuse a role swap before the LLM, and replace a reply
## that slipped through and speaks as the candidate.
##

from __future__ import annotations

from collections.abc import Iterable, Iterator

from .personas import is_role_inversion_attempt, looks_like_candidate_reply, refusal_line


def refusal_for_role_inversion(user_text: str | None, persona_id: str | None) -> str | None:
	if is_role_inversion_attempt(user_text):
		return refusal_line(persona_id)
	return None


def enforce_recruiter_role(response: str, persona_id: str | None) -> str:
	if looks_like_candidate_reply(response):
		return refusal_line(persona_id)
	return response


def guard_recruiter_sentences(
	sentences: Iterable[str], persona_id: str | None
) -> Iterator[str]:
	"""
	enforce_recruiter_role for a reply spoken while it is written. Each
	sentence is checked with the ones before it. A reply that starts as the
	candidate becomes the refusal; one that turns into the candidate later
	stops there, since its start has already been heard.
	"""
	said = ""
	for sentence in sentences:
		heard = f"{said} {sentence}".strip()
		if looks_like_candidate_reply(heard):
			if not said:
				yield refusal_line(persona_id)
			return
		said = heard
		yield sentence
