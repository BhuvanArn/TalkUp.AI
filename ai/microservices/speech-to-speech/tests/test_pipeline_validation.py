"""Unit tests for STT hallucination filtering."""

from __future__ import annotations

from engine.transcription_validation import (
	contains_hallucination_pattern,
	is_prompt_echo,
	should_drop_segment_text,
	validate_transcription,
)


class TestHallucinationPatterns:
	def test_detects_sous_titrage_st_501(self) -> None:
		assert contains_hallucination_pattern("Sous-titrage ST' 501")

	def test_detects_amara_subtitles(self) -> None:
		assert contains_hallucination_pattern(
			"Sous-titres réalisés par la communauté d'Amara.org",
		)

	def test_accepts_normal_interview_answer(self) -> None:
		assert not contains_hallucination_pattern(
			"J'ai cinq ans d'expérience en développement backend avec Python.",
		)


class TestValidateTranscription:
	def test_rejects_obvious_subtitle_hallucination(self) -> None:
		valid, reason = validate_transcription("Sous-titrage ST' 501")
		assert not valid
		assert reason == "hallucination"

	def test_rejects_repetitive_gibberish(self) -> None:
		valid, reason = validate_transcription("euh euh euh")
		assert not valid
		assert reason == "repetition"

	def test_accepts_substantive_answer(self) -> None:
		valid, reason = validate_transcription(
			"Je travaille principalement sur des APIs REST et des microservices.",
		)
		assert valid
		assert reason == ""

	def test_rejects_whisper_prompt_echo(self) -> None:
		valid, reason = validate_transcription(
			"Transcription d'un entretien d'embauche professionnel en français.",
		)
		assert not valid
		assert reason == "hallucination"

	def test_rejects_whisper_prompt_fragment(self) -> None:
		valid, reason = validate_transcription(
			"Transcription d'un entretien d'embauche",
		)
		assert not valid
		assert reason == "hallucination"

	def test_accepts_answer_that_mentions_entretien(self) -> None:
		valid, reason = validate_transcription(
			"Je prépare un entretien d'embauche pour un poste de développeur.",
		)
		assert valid
		assert reason == ""

	def test_accepts_answer_that_is_a_mid_prompt_fragment(self) -> None:
		valid, reason = validate_transcription("Un entretien d'embauche professionnel.")
		assert valid
		assert reason == ""


class TestShouldDropSegment:
	def test_drops_subtitle_segment_even_when_confident(self) -> None:
		assert should_drop_segment_text(
			"Sous-titrage ST' 501",
			no_speech_prob=0.1,
			avg_logprob=-0.1,
		)

	def test_keeps_confident_interview_speech(self) -> None:
		assert not should_drop_segment_text(
			"Je suis développeur full stack depuis trois ans.",
			no_speech_prob=0.1,
			avg_logprob=-0.2,
		)

	def test_drops_confident_prompt_echo(self) -> None:
		assert should_drop_segment_text(
			"Transcription d’un entretien d’embauche professionnel en francais.",
			no_speech_prob=0.05,
			avg_logprob=-0.1,
		)


class TestPromptEcho:
	def test_detects_full_prompt_and_prefix(self) -> None:
		assert is_prompt_echo(
			"Transcription d'un entretien d'embauche professionnel en francais.",
		)
		assert is_prompt_echo("Transcription d'un entretien")

	def test_ignores_real_answer_sharing_prompt_words(self) -> None:
		assert not is_prompt_echo(
			"C'est un entretien professionnel en français, pour un CDI.",
		)
		assert not is_prompt_echo("entretien")
