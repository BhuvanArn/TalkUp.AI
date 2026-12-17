##
## Talkup Project, 2026
## TalkUp.AI
## Spell numbers for the French Pocket TTS model.
##
## The French checkpoint was trained on almost no digits, so "15 minutes"
## comes out broken. The words sent to the client stay unchanged; only the
## text that is synthesized is rewritten here.
##

from __future__ import annotations

import re

_UNITS = (
	"zéro",
	"un",
	"deux",
	"trois",
	"quatre",
	"cinq",
	"six",
	"sept",
	"huit",
	"neuf",
	"dix",
	"onze",
	"douze",
	"treize",
	"quatorze",
	"quinze",
	"seize",
)

# A number glued to a letter ("ES6", "K8s", "CO2", "v2.0") is an identifier.
# Also skip the fraction of "v2.0": a digit sitting right after "letter-or-digit + dot".
_NOT_WORD_BEFORE = r"(?<![\w])(?<![\w]\.)"
_NOT_WORD_AFTER = r"(?![\w])"
# "24h/24" is a duration ratio, not a clock time.
_TIME_RATIO = re.compile(
	rf"{_NOT_WORD_BEFORE}(\d{{1,2}})\s*h\s*/\s*(\d{{1,2}}){_NOT_WORD_AFTER}",
	re.IGNORECASE,
)
# "15h", "15h30", "15 h 30", "35h", but not "5 heures" or "3 hommes".
_TIME = re.compile(
	rf"{_NOT_WORD_BEFORE}(\d{{1,2}})\s*h(?:\s*(\d{{1,2}})(?!\d)|(?![^\W\d_]))",
	re.IGNORECASE,
)
# Amounts may use a space or dot thousands separator: "2 500 €", "10.000", "1 000 000 €".
_AMOUNT = (
	r"\d{1,3}(?:\.\d{3})+(?:[.,]\d+)?"
	r"|\d{1,3}(?: \d{3})+(?:[.,]\d+)?"
	r"|\d+(?:[.,]\d+)?"
)
_PERCENT = re.compile(rf"{_NOT_WORD_BEFORE}({_AMOUNT})\s*%")
_EURO = re.compile(rf"{_NOT_WORD_BEFORE}({_AMOUNT})\s*€")
# Suffix glued to the digits ("1er", "2e"), not "1 e-mail".
_ORDINAL = re.compile(
	rf"{_NOT_WORD_BEFORE}(\d+)(er|ère|ere|re|ème|eme|e)(?![\w-])",
	re.IGNORECASE,
)
# No spaces around the separator: "2022. 3 projets" and "1, 2 et 3" are not decimals.
_DECIMAL = re.compile(rf"{_NOT_WORD_BEFORE}(\d+)[.,](\d+){_NOT_WORD_AFTER}")
# "10.000" and "1.000.000" are thousands, unlike "2.5".
_DOT_GROUPED = re.compile(rf"{_NOT_WORD_BEFORE}\d{{1,3}}(?:\.\d{{3}})+{_NOT_WORD_AFTER}")
_DOT_THOUSANDS = re.compile(r"\d{1,3}(?:\.\d{3})+")
_MAX_SPELLED_DIGITS = 15
_GROUPED = re.compile(rf"{_NOT_WORD_BEFORE}\d{{1,3}}(?: \d{{3}})+{_NOT_WORD_AFTER}")
_INTEGER = re.compile(rf"{_NOT_WORD_BEFORE}\d+{_NOT_WORD_AFTER}")
_NUMERO = re.compile(r"\bn\s*°\s*", re.IGNORECASE)


def _under_hundred(value: int) -> str:
	if value < 17:
		return _UNITS[value]
	if value < 20:
		return "dix-" + _UNITS[value - 10]
	if value < 70:
		tens, unit = divmod(value, 10)
		word = ("", "", "vingt", "trente", "quarante", "cinquante", "soixante")[tens]
		if unit == 0:
			return word
		if unit == 1:
			return f"{word} et un"
		return f"{word}-{_UNITS[unit]}"
	if value < 80:
		if value == 71:
			return "soixante et onze"
		return "soixante-" + _under_hundred(value - 60)
	if value == 80:
		return "quatre-vingts"
	return "quatre-vingt-" + _under_hundred(value - 80)


def _under_thousand(value: int) -> str:
	if value < 100:
		return _under_hundred(value)
	hundreds, rest = divmod(value, 100)
	if hundreds == 1:
		head = "cent"
	elif rest == 0:
		head = f"{_UNITS[hundreds]} cents"
	else:
		head = f"{_UNITS[hundreds]} cent"
	if rest == 0:
		return head
	return f"{head} {_under_hundred(rest)}"


def spell_integer(value: int) -> str:
	"""French cardinal, for an integer the model would otherwise skip."""
	if value < 0:
		return "moins " + spell_integer(-value)
	if value < 1000:
		return _under_thousand(value)
	if value < 1_000_000:
		thousands, rest = divmod(value, 1000)
		# "deux cent mille", "quatre-vingt mille": no plural s before mille.
		head = "mille" if thousands == 1 else re.sub(
			r"(cent|vingt)s$", r"\1", _under_thousand(thousands)
		) + " mille"
		if rest == 0:
			return head
		return f"{head} {_under_thousand(rest)}"
	millions, rest = divmod(value, 1_000_000)
	head = "un million" if millions == 1 else f"{spell_integer(millions)} millions"
	if rest == 0:
		return head
	return f"{head} {spell_integer(rest)}"


def _spell_token(token: str) -> str:
	if (len(token) > 1 and token.startswith("0")) or len(token) > _MAX_SPELLED_DIGITS:
		return " ".join(_UNITS[int(digit)] for digit in token)
	return spell_integer(int(token))


def _spell_decimal(whole: str, fraction: str) -> str:
	spoken_fraction = _spell_token(fraction) if len(fraction) <= 2 else " ".join(
		_UNITS[int(digit)] for digit in fraction
	)
	return f"{_spell_token(whole)} virgule {spoken_fraction}"


def _hours_phrase(hour: int) -> str:
	"""'heure' is feminine: 'vingt et une heures', 'une heure'."""
	if hour == 0:
		return "zéro heure"
	if hour == 1:
		return "une heure"
	word = spell_integer(hour)
	if word.endswith(" et un") or word.endswith("-un"):
		word = word[:-2] + "une"
	return f"{word} heures"


def _ordinal(value: int, feminine: bool) -> str:
	if value == 1:
		return "première" if feminine else "premier"
	special = {
		2: "deuxième",
		3: "troisième",
		4: "quatrième",
		5: "cinquième",
		6: "sixième",
		9: "neuvième",
	}
	if value in special:
		return special[value]
	word = spell_integer(value)
	if word.endswith("e"):
		word = word[:-1]
	elif word.endswith("s"):
		word = word[:-1]
	return word + "ième"


def spell_for_speech(text: str) -> str:
	"""Rewrite digits so the French Pocket TTS model can pronounce them."""
	if not text:
		return ""
	spoken = text.replace("\u00a0", " ").replace("\u202f", " ").strip()
	spoken = _NUMERO.sub("numéro ", spoken)

	def time_ratio(match: re.Match[str]) -> str:
		left = int(match.group(1))
		right = int(match.group(2))
		return f"{_hours_phrase(left)} sur {spell_integer(right)}"

	def time_of(match: re.Match[str]) -> str:
		hour = int(match.group(1))
		minute_text = match.group(2)
		# 25h30 is still a duration. Only a clock time rejects minutes past 59.
		if hour <= 23 and minute_text is not None and int(minute_text) > 59:
			return match.group(0)
		if hour == 0:
			clock = "minuit" if not minute_text else "zéro heure"
		else:
			clock = _hours_phrase(hour)
		if minute_text and int(minute_text) != 0:
			clock = f"{clock} {spell_integer(int(minute_text))}"
		return clock

	def amount_of(raw: str) -> str:
		compact = raw.replace(" ", "")
		if _DOT_THOUSANDS.fullmatch(compact):
			return _spell_token(compact.replace(".", ""))
		mixed = re.fullmatch(r"(\d{1,3}(?:\.\d{3})+),(\d+)", compact)
		if mixed:
			return _spell_decimal(mixed.group(1).replace(".", ""), mixed.group(2))
		if re.search(r"[.,]", compact):
			whole, fraction = compact.replace(".", ",").split(",", 1)
			return _spell_decimal(whole, fraction)
		return _spell_token(compact)

	def euro_of(raw: str) -> str:
		compact = raw.replace(" ", "")
		if _DOT_THOUSANDS.fullmatch(compact):
			compact = compact.replace(".", "")
		if compact == "1":
			return "un euro"
		spoken_amount = amount_of(raw)
		# "un million d'euros", "deux millions d'euros".
		if spoken_amount.endswith(" million") or spoken_amount.endswith(" millions"):
			return f"{spoken_amount} d'euros"
		return f"{spoken_amount} euros"

	spoken = _TIME_RATIO.sub(time_ratio, spoken)
	spoken = _TIME.sub(time_of, spoken)
	spoken = _PERCENT.sub(lambda match: f"{amount_of(match.group(1))} pour cent", spoken)
	spoken = _EURO.sub(lambda match: euro_of(match.group(1)), spoken)

	def ordinal_of(match: re.Match[str]) -> str:
		suffix = match.group(2).lower()
		feminine = suffix in {"re", "ère", "ere"}
		return _ordinal(int(match.group(1)), feminine)

	spoken = _ORDINAL.sub(ordinal_of, spoken)
	spoken = _DOT_GROUPED.sub(
		lambda match: spell_integer(int(match.group(0).replace(".", ""))),
		spoken,
	)
	spoken = _DECIMAL.sub(lambda match: _spell_decimal(match.group(1), match.group(2)), spoken)
	spoken = _GROUPED.sub(lambda match: spell_integer(int(match.group(0).replace(" ", ""))), spoken)
	spoken = _INTEGER.sub(lambda match: _spell_token(match.group(0)), spoken)
	return re.sub(r"\s{2,}", " ", spoken).strip()
