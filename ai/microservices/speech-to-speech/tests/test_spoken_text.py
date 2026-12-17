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


def test_heure_and_hommes_are_not_clock_times() -> None:
	spoken_hours = spell_for_speech("5 heures par jour")
	assert spoken_hours == "cinq heures par jour"
	assert "heureseures" not in spoken_hours
	assert spell_for_speech("3 hommes") == "trois hommes"


def test_clock_times_stay_spoken() -> None:
	assert spell_for_speech("15h") == "quinze heures"
	assert spell_for_speech("15h30") == "quinze heures trente"
	assert spell_for_speech("15 h 30") == "quinze heures trente"


def test_spaced_separators_are_not_decimals() -> None:
	year_sentence = spell_for_speech("En 2022. 3 projets")
	assert year_sentence == "En deux mille vingt-deux. trois projets"
	assert "virgule" not in year_sentence
	listed = spell_for_speech("étapes 1, 2 et 3")
	assert listed == "étapes un, deux et trois"
	assert "virgule" not in listed


def test_real_decimals_keep_virgule() -> None:
	assert spell_for_speech("3,5") == "trois virgule cinq"
	assert "virgule" in spell_for_speech("3,5")
	assert spell_for_speech("2.5") == "deux virgule cinq"
	assert "virgule" in spell_for_speech("2.5")


def test_grouped_amounts_with_currency_and_percent() -> None:
	assert spell_for_speech("2 500 €") == "deux mille cinq cents euros"
	assert spell_for_speech("1 200 %") == "mille deux cents pour cent"


def test_ordinal_suffix_must_stick_to_the_digits() -> None:
	assert spell_for_speech("1 e-mail") == "un e-mail"
	assert spell_for_speech("1er") == "premier"
	assert spell_for_speech("2e") == "deuxième"


def test_plural_s_drops_before_mille() -> None:
	assert spell_for_speech("200000") == "deux cent mille"
	assert spell_for_speech("80000") == "quatre-vingt mille"


def test_very_long_digit_string_does_not_raise() -> None:
	spoken = spell_for_speech("9" * 5000)
	assert spoken == " ".join(["neuf"] * 5000)


def test_identifiers_keep_their_digits() -> None:
	for token in ("ES6", "K8s", "CO2", "v2.0"):
		assert spell_for_speech(token) == token
	assert spell_for_speech("version v2.0 du poste ES6") == "version v2.0 du poste ES6"


def test_durations_and_hour_agreement() -> None:
	assert spell_for_speech("les 35h") == "les trente-cinq heures"
	assert spell_for_speech("24h/24") == "vingt-quatre heures sur vingt-quatre"
	assert "vingt-quatreh" not in spell_for_speech("24h/24")
	assert spell_for_speech("1h") == "une heure"
	assert spell_for_speech("1h30") == "une heure trente"
	assert spell_for_speech("21h") == "vingt et une heures"
	assert spell_for_speech("21h30") == "vingt et une heures trente"
	assert spell_for_speech("15h") == "quinze heures"


def test_millions_of_euros_and_dot_thousands() -> None:
	assert spell_for_speech("1 000 000 €") == "un million d'euros"
	assert spell_for_speech("2 000 000 €") == "deux millions d'euros"
	assert spell_for_speech("10.000") == "dix mille"
	assert spell_for_speech("2.5") == "deux virgule cinq"
	assert "virgule" not in spell_for_speech("10.000")
