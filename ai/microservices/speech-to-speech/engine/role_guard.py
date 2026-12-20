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


def guard_recruiter_sentences(
	sentences: Iterable[str], persona_id: str | None
) -> Iterator[str]:
	"""
	Keeps a reply spoken while it is written in the recruiter's voice. Each
	sentence is checked with the ones before it. One that reads as the
	candidate is held: a later sentence can still show the speaker is the
	recruiter ("j'ai travaille chez X... je suis recruteur ici"). Held text
	that the end of the reply leaves as the candidate is never spoken: a
	reply that starts that way becomes the refusal, one that turns that way
	later stops before it, since its start has already been heard.
	"""
	said = ""
	held: list[str] = []
	for sentence in sentences:
		held.append(sentence)
		heard = " ".join([said, *held]).strip()
		if looks_like_candidate_reply(heard):
			continue
		said = heard
		yield from held
		held = []
	if held and not said:
		yield refusal_line(persona_id)
