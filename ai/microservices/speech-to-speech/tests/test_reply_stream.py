##
## Talkup Project, 2026
## TalkUp.AI
## The recruiter's reply split into spoken sentences while the LLM writes it.
##

from __future__ import annotations

import threading

import pytest

from engine.openrouter import iter_sse_text
from engine.personas import refusal_line
from engine.reply_stream import (
	MAX_SENTENCE_CHARS,
	prefetch,
	sanitize_llm_response,
	split_sentences,
)
from engine.role_guard import guard_recruiter_sentences


def _tokens(text: str, size: int = 3) -> list[str]:
	return [text[i : i + size] for i in range(0, len(text), size)]


class TestSplitSentences:
	def test_splits_a_reply_written_token_by_token(self) -> None:
		text = "Merci pour cette presentation. Quel est votre dernier poste ? Et pourquoi partir !"

		assert list(split_sentences(_tokens(text))) == [
			"Merci pour cette presentation.",
			"Quel est votre dernier poste ?",
			"Et pourquoi partir !",
		]

	def test_a_sentence_leaves_before_the_next_one_is_written(self) -> None:
		read: list[str] = []

		def pieces():
			for piece in ["Merci pour cette reponse. ", "Ensuite", " ?"]:
				read.append(piece)
				yield piece

		sentences = split_sentences(pieces())

		assert next(sentences) == "Merci pour cette reponse."
		assert read == ["Merci pour cette reponse. "]

	def test_a_short_sentence_waits_for_the_next(self) -> None:
		assert list(split_sentences(["Bien. Parlez-moi de vous."])) == [
			"Bien. Parlez-moi de vous.",
		]

	def test_a_year_ends_a_sentence_but_a_list_number_does_not(self) -> None:
		text = "J'ai commence ce poste en 2020. Parlez-moi de ce poste.\n1. Votre role dans l'equipe."

		assert list(split_sentences(_tokens(text))) == [
			"J'ai commence ce poste en 2020.",
			"Parlez-moi de ce poste.",
			"1. Votre role dans l'equipe.",
		]

	def test_an_abbreviation_does_not_end_the_sentence(self) -> None:
		assert list(split_sentences(["Je suis M. Durand, recruteur. Bonjour a vous."])) == [
			"Je suis M. Durand, recruteur.",
			"Bonjour a vous.",
		]

	def test_a_role_marker_ends_the_reply(self) -> None:
		text = "Tres bien, merci beaucoup.\nuser: Je suis le candidat."

		assert list(split_sentences(_tokens(text))) == ["Tres bien, merci beaucoup."]

	def test_placeholders_are_not_spoken(self) -> None:
		assert list(split_sentences(["Bonjour [Prenom du candidat] ! Asseyez-vous."])) == [
			"Bonjour ! Asseyez-vous.",
		]

	def test_a_long_sentence_is_cut_at_a_comma(self) -> None:
		clause = "nous allons parler de votre parcours, "
		text = clause * 6 + "puis de vos questions."

		sentences = list(split_sentences(_tokens(text)))

		assert len(sentences) > 1
		assert all(len(sentence) <= MAX_SENTENCE_CHARS for sentence in sentences)
		assert " ".join(sentences) == text.strip()

	def test_matches_the_whole_text_cleaning(self) -> None:
		text = "Bonjour !\n\nJe suis Sophie, recruteuse.\tParlez-moi de vous."

		assert " ".join(split_sentences(_tokens(text))) == sanitize_llm_response(text)


class TestPrefetch:
	def test_keeps_the_order(self) -> None:
		assert list(prefetch(iter(["a", "b", "c"]))) == ["a", "b", "c"]

	def test_raises_the_error_after_the_items_before_it(self) -> None:
		def items():
			yield "a"
			raise ValueError("llm down")

		read = prefetch(items())

		assert next(read) == "a"
		with pytest.raises(ValueError, match="llm down"):
			next(read)

	def test_reads_ahead_while_the_current_item_is_used(self) -> None:
		second_read = threading.Event()

		def items():
			yield "a"
			second_read.set()
			yield "b"

		read = prefetch(items())
		assert next(read) == "a"

		assert second_read.wait(timeout=2)
		read.close()

	def test_stopping_closes_the_source(self) -> None:
		closed = threading.Event()

		def items():
			try:
				yield "a"
				yield "b"
				yield "c"
			finally:
				closed.set()

		read = prefetch(items())
		assert next(read) == "a"
		read.close()

		assert closed.wait(timeout=2)


class TestOpenRouterStream:
	def test_reads_the_text_deltas(self) -> None:
		lines = [
			b": OPENROUTER PROCESSING\n",
			b"\n",
			b'data: {"choices":[{"delta":{"role":"assistant","content":""}}]}\n',
			b'data: {"choices":[{"delta":{"content":"Bon"}}]}\n',
			b"\n",
			b'data: {"choices":[{"delta":{"content":"jour."}}]}\n',
			b"data: [DONE]\n",
			b'data: {"choices":[{"delta":{"content":"ignored"}}]}\n',
		]

		assert list(iter_sse_text(lines)) == ["Bon", "jour."]

	def test_an_error_event_raises(self) -> None:
		lines = [
			b'data: {"choices":[{"delta":{"content":"Bon"}}]}\n',
			b'data: {"error":{"message":"overloaded"}}\n',
		]

		with pytest.raises(ValueError, match="overloaded"):
			list(iter_sse_text(lines))


class TestGuardRecruiterSentences:
	PITCH = "En tant que candidat, je suis developpeur depuis cinq ans."

	def test_a_recruiter_reply_is_kept(self) -> None:
		sentences = ["Merci beaucoup.", "Parlez-moi de votre dernier poste."]

		assert list(guard_recruiter_sentences(sentences, "sophie-martin")) == sentences

	def test_a_reply_that_starts_as_the_candidate_is_refused(self) -> None:
		assert list(guard_recruiter_sentences([self.PITCH, "Merci."], "sophie-martin")) == [
			refusal_line("sophie-martin"),
		]

	def test_a_reply_that_turns_into_the_candidate_stops_there(self) -> None:
		sentences = ["Merci beaucoup.", self.PITCH, "Merci."]

		assert list(guard_recruiter_sentences(sentences, "sophie-martin")) == [
			"Merci beaucoup.",
		]

	def test_a_recruiter_who_tells_her_background_first_is_not_refused(self) -> None:
		sentences = [
			"J'ai travaillé chez Capgemini pendant dix ans.",
			"Aujourd'hui je suis recruteuse ici, parlons de vous.",
		]

		assert list(guard_recruiter_sentences(sentences, "sophie-martin")) == sentences

	def test_a_held_sentence_leaves_with_the_one_that_clears_it(self) -> None:
		said: list[str] = []

		def sentences():
			for sentence in [
				"Bonjour.",
				"J'ai travaillé chez Capgemini pendant dix ans.",
				"Je suis recruteuse ici.",
				"Et vous ?",
			]:
				said.append(sentence)
				yield sentence

		guarded = guard_recruiter_sentences(sentences(), "sophie-martin")

		assert next(guarded) == "Bonjour."
		assert next(guarded) == "J'ai travaillé chez Capgemini pendant dix ans."
		assert said[-1] == "Je suis recruteuse ici."
		assert list(guarded) == ["Je suis recruteuse ici.", "Et vous ?"]
