"""French number spelling for Pocket TTS."""

from engine.spoken_text import spell_for_speech, spell_integer


def test_fifteen_minutes_is_spoken() -> None:
	assert spell_for_speech("L'entretien dure 15 minutes.") == (
		"L'entretien dure quinze minutes."
	)


def test_years_and_percent() -> None:
	assert spell_for_speech("14% entre 2016 et 2022") == (
		"quatorze pour cent entre deux mille seize et deux mille vingt-deux"
	)


def test_decimal_comma() -> None:
	assert spell_for_speech("une note de 3,5") == "une note de trois virgule cinq"


def test_clock_and_ordinal() -> None:
	assert spell_for_speech("Rendez-vous à 15h30, le 1er tour.") == (
		"Rendez-vous à quinze heures trente, le premier tour."
	)


def test_eighties_and_seventy_one() -> None:
	assert spell_integer(80) == "quatre-vingts"
	assert spell_integer(71) == "soixante et onze"
	assert spell_integer(81) == "quatre-vingt-un"
	assert spell_integer(200) == "deux cents"
	assert spell_integer(201) == "deux cent un"


def test_prose_without_digits_is_unchanged() -> None:
	sentence = "Bonjour, parlez-moi de votre parcours."
	assert spell_for_speech(sentence) == sentence
