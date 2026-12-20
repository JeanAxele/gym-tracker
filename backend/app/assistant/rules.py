"""Rule-based interpreter for common gym phrases (Italian + English).

Runs before the LLM: free, instant, deterministic. It returns the same closed
`ProviderInterpretation` the OpenAI provider returns, so everything after it
(resolvers, previews, execute) is unchanged. It never invents ids: exercises
are mapped to *catalog names* taken from the request context.

Anything it does not fully understand returns ``None`` and is left to the LLM
(when an API key is configured) — a wrong guess is worse than a fallback.

Covered:
  - "panca piana 3 serie da 10 a 60 kg", "squat 3x8 a 100", "3 serie da 12"
  - "panca 10 a 60", "60 kg per 10", "trazioni 8 ripetizioni", "plank 60 secondi"
  - "aggiungi stacco da terra"
  - "altra serie", "stesso peso", "8 con lo stesso peso", "5 chili in più"
  - "fine allenamento"
"""

from __future__ import annotations

import re
import unicodedata
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

from app.assistant.models import ProviderIntent, ProviderInterpretation

MAX_SETS_PER_PHRASE = 7  # + one add_exercise stays within ASSISTANT_MAX_COMMANDS (8)

# Italian gym vocabulary → seeded catalog names. Only used when that name is
# actually in the user's catalog (context), so a missing exercise falls back.
ALIASES: dict[str, str] = {
    "panca": "Bench Press",
    "panca piana": "Bench Press",
    "distensioni panca": "Bench Press",
    "distensioni panca piana": "Bench Press",
    "panca inclinata": "Incline Dumbbell Press",
    "panca inclinata manubri": "Incline Dumbbell Press",
    "spinte manubri panca inclinata": "Incline Dumbbell Press",
    "piegamenti": "Push Up",
    "piegamenti braccia": "Push Up",
    "flessioni": "Push Up",
    "stacco": "Deadlift",
    "stacchi": "Deadlift",
    "stacco terra": "Deadlift",
    "stacchi terra": "Deadlift",
    "trazioni": "Pull Up",
    "trazioni sbarra": "Pull Up",
    "rematore": "Barbell Row",
    "rematore bilanciere": "Barbell Row",
    "lat machine": "Lat Pulldown",
    "lat": "Lat Pulldown",
    "squat": "Back Squat",
    "squat bilanciere": "Back Squat",
    "squat frontale": "Front Squat",
    "pressa": "Leg Press",
    "pressa gambe": "Leg Press",
    "stacco rumeno": "Romanian Deadlift",
    "stacchi rumeni": "Romanian Deadlift",
    "curl femorali": "Leg Curl",
    "femorali": "Leg Curl",
    "leg curl": "Leg Curl",
    "polpacci": "Calf Raise",
    "calf": "Calf Raise",
    "lento avanti": "Overhead Press",
    "military": "Overhead Press",
    "spinte sopra testa": "Overhead Press",
    "alzate laterali": "Lateral Raise",
    "alzate": "Lateral Raise",
    "curl bilanciere": "Barbell Curl",
    "curl manubri": "Dumbbell Curl",
    "pushdown": "Triceps Pushdown",
    "push down": "Triceps Pushdown",
    "tricipiti cavi": "Triceps Pushdown",
    "french press": "Skullcrusher",
    "plank frontale": "Plank",
    "sollevamento gambe": "Hanging Leg Raise",
    "alzate gambe": "Hanging Leg Raise",
    "crunch cavi": "Cable Crunch",
    "crunch cavo": "Cable Crunch",
}

# Words ignored when comparing exercise phrases ("lo stacco da terra" = "stacco terra").
_STOP = {
    "il", "lo", "la", "i", "gli", "le", "l", "un", "uno", "una", "al", "alla", "ai", "agli",
    "alle", "col", "coi", "con", "da", "di", "del", "della", "dei", "delle", "sul", "sulla",
    "sulle", "sui", "su", "a", "the", "with", "on", "of", "esercizio", "exercise",
}

_UNITS = {
    "kg": "kg", "kgs": "kg", "chili": "kg", "chilo": "kg", "kili": "kg", "kilo": "kg",
    "kilos": "kg", "chilogrammi": "kg", "kilogrammi": "kg", "kilograms": "kg", "kilogram": "kg",
    "ripetizioni": "reps", "ripetizione": "reps", "rip": "reps", "reps": "reps", "rep": "reps",
    "volte": "reps", "repetitions": "reps",
    "serie": "sets", "set": "sets", "sets": "sets",
    "secondi": "sec", "secondo": "sec", "sec": "sec", "seconds": "sec", "second": "sec",
    "minuti": "min", "minuto": "min", "min": "min", "minutes": "min", "minute": "min",
}

_IT_UNITS = {
    "zero": 0, "uno": 1, "una": 1, "un": 1, "due": 2, "tre": 3, "quattro": 4, "cinque": 5,
    "sei": 6, "sette": 7, "otto": 8, "nove": 9, "dieci": 10, "undici": 11, "dodici": 12,
    "tredici": 13, "quattordici": 14, "quindici": 15, "sedici": 16, "diciassette": 17,
    "diciotto": 18, "diciannove": 19,
}
_IT_TENS = {
    "venti": 20, "trenta": 30, "quaranta": 40, "cinquanta": 50, "sessanta": 60,
    "settanta": 70, "ottanta": 80, "novanta": 90,
}
_EN = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
    "eighty": 80, "ninety": 90, "hundred": 100,
}


def _strip_accents(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn"
    )


def italian_number(word: str) -> Optional[int]:
    """0-199 in words: "sessanta", "ventotto", "centoventi", "trentuno"."""
    if word in _IT_UNITS and word not in {"un"}:
        return _IT_UNITS[word]
    value = 0
    rest = word
    if rest.startswith("cento"):
        value, rest = 100, rest[5:]
        if not rest:
            return value
    for tens_word, tens in _IT_TENS.items():
        # elision: "ventuno", "trentotto" drop the final vowel
        for stem in (tens_word, tens_word[:-1]):
            if rest.startswith(stem):
                tail = rest[len(stem):]
                if not tail:
                    return value + tens
                unit = _IT_UNITS.get(tail)
                if unit is not None and 0 < unit < 10:
                    return value + tens + unit
    if value and rest in _IT_UNITS:
        return value + _IT_UNITS[rest]
    return None


def normalize_utterance(text: str) -> str:
    """Lowercase, no accents, numbers as digits, units as fixed tokens."""
    s = _strip_accents(text.lower())
    s = re.sub(r"(?<=\d),(?=\d)", ".", s)  # 62,5 → 62.5
    s = re.sub(r"(\d)\s*x\s*(\d)", r"\1 x \2", s)  # 3x10 → 3 x 10
    s = re.sub(r"(\d)(kg|kili|chili)\b", r"\1 \2", s)  # 60kg → 60 kg
    s = re.sub(r"[^a-z0-9.\s]", " ", s)
    s = re.sub(r"\.(?!\d)", " ", s)
    words = s.split()

    out: list[str] = []
    i = 0
    while i < len(words):
        word = words[i]
        if re.fullmatch(r"\d+(?:\.\d+)?", word):
            number: Any = word
        else:
            number = _EN.get(word)
            if number is None and word not in {"un"}:
                number = italian_number(word)
            if word == "un" and i + 1 < len(words) and _UNITS.get(words[i + 1]) in {"min", "sec"}:
                number = 1  # "un minuto"
        if number is not None:
            # "sessanta e mezzo", "sixty and a half"
            if words[i + 1 : i + 3] == ["e", "mezzo"]:
                out.append(f"{number}.5")
                i += 3
                continue
            out.append(str(number))
        elif word == "mezzo" and out and re.fullmatch(r"\d+", out[-1]):
            out[-1] = f"{out[-1]}.5"
        else:
            out.append(_UNITS.get(word, word))
        i += 1
    return " ".join(out)


def _phrase_key(text: str) -> str:
    words = [w for w in _strip_accents(text.lower()).replace("-", " ").split() if w not in _STOP]
    return " ".join(words)


_PREFIX = re.compile(
    r"^(?:(?:ho fatto|ho finito|fatto|fatte|registra|segna|metti|log|record|did|done)(?:\s+|$))+"
)


class ExerciseMatcher:
    """Map a spoken exercise phrase to a catalog name from the request context."""

    def __init__(self, context: dict[str, Any]) -> None:
        catalog = context.get("catalog") or []
        self.catalog_names = {row["name"] for row in catalog if row.get("name")}
        self.lookup: dict[str, str] = {}
        session = context.get("session") or {}
        self.session_names = {
            _phrase_key(row["name"]) for row in session.get("exercises") or [] if row.get("name")
        }
        self.has_session = bool(context.get("has_explicit_session"))
        for row in catalog:
            name = row.get("name")
            if not name:
                continue
            for label in [name, *(row.get("synonyms") or [])]:
                self.lookup.setdefault(_phrase_key(label), name)
        for alias, name in ALIASES.items():
            if name in self.catalog_names:
                self.lookup.setdefault(_phrase_key(alias), name)

    def match(self, phrase: str) -> Optional[str]:
        key = _phrase_key(phrase)
        if not key:
            return None
        return self.lookup.get(key)

    def on_session(self, name: str) -> bool:
        return _phrase_key(name) in self.session_names


_NUM = r"\d+(?:\.\d+)?"
_INT = r"\d+"
_WEIGHT_SEP = r"(?:a|con|at|with|da|per|x|for)"

_FINISH = re.compile(
    r"^(?:(?:fine|termina|chiudi|finisci|concludi)(?: l)? allenamento"
    r"|allenamento (?:finito|terminato|concluso)"
    r"|(?:finish|end)(?: the)? workout|workout (?:done|finished))$"
)
_ADD = re.compile(r"^(?:aggiungi|inserisci|add)\s+(?P<ex>.+)$")
_ANOTHER = re.compile(r"^(?:(?:un )?altra|ancora(?: 1)?|another|one more)(?: sets)?(?: uguale)?$")
_SAME_ALL = re.compile(r"^(?:stesso peso|same weight|stessa cosa|uguale)$")
_REPS_SAME_WEIGHT = re.compile(
    rf"^(?P<reps>{_INT})(?: reps)? (?:con |a |with )?(?:lo |the )?(?:stesso peso|same weight)$"
)
_SAME_REPS_WEIGHT = re.compile(
    rf"^(?:stesse reps|same reps) {_WEIGHT_SEP} (?P<w>{_NUM})(?: kg)?$"
)
_DELTA = re.compile(
    rf"^(?:(?P<d1>{_NUM}) kg (?:in )?(?P<dir1>piu|more|meno|less)"
    rf"|(?P<dir2>piu|plus|meno|minus) (?P<d2>{_NUM}) kg)$"
)
_MULTI = re.compile(
    # "3 serie da 10 (a 60)", or the short "3x10": never a bare "10 da 60" (= one set).
    rf"^(?P<ex>.*?)\s*(?P<n>{_INT}) (?:sets(?: (?:da|di|of|x|per))?|x|by) "
    rf"(?P<reps>{_INT})(?: reps)?(?: {_WEIGHT_SEP} (?P<w>{_NUM})(?: kg)?)?$"
)
_SINGLE = re.compile(
    rf"^(?P<ex>.*?)\s*(?P<reps>{_INT})(?: reps)? {_WEIGHT_SEP} (?P<w>{_NUM})(?: kg)?$"
)
_WEIGHT_FIRST = re.compile(
    rf"^(?P<ex>.*?)\s*(?P<w>{_NUM}) kg (?:per|x|for|da) (?P<reps>{_INT})(?: reps)?$"
)
_REPS_ONLY = re.compile(rf"^(?P<ex>.*?)\s*(?P<reps>{_INT}) reps$")
_DURATION = re.compile(rf"^(?P<ex>.*?)\s*(?P<v>{_NUM}) (?P<unit>sec|min)$")


def _dec(value: Optional[str]) -> Optional[Decimal]:
    if value is None:
        return None
    try:
        return Decimal(value)
    except InvalidOperation:
        return None


class RuleBasedProvider:
    """Same interface as the LLM provider, but returns None when unsure."""

    def interpret(self, text: str, context: dict[str, Any]) -> Optional[ProviderInterpretation]:
        s = normalize_utterance(text)
        if not s:
            return None
        matcher = ExerciseMatcher(context)

        if _FINISH.match(s):
            return _ready(ProviderIntent(type="finish_session"))

        m = _ADD.match(s)
        if m:
            name = matcher.match(m["ex"])
            return _ready(ProviderIntent(type="add_exercise", query=name)) if name else None

        if _ANOTHER.match(s) or _SAME_ALL.match(s):
            return _ready(_last_set(reps=True, weight=True))

        m = _REPS_SAME_WEIGHT.match(s)
        if m:
            intent = _last_set(weight=True)
            intent.reps = int(m["reps"])
            return _ready(intent)

        m = _SAME_REPS_WEIGHT.match(s)
        if m:
            intent = _last_set(reps=True)
            intent.weight_kg = _dec(m["w"])
            return _ready(intent)

        m = _DELTA.match(s)
        if m:
            amount = _dec(m["d1"] or m["d2"])
            direction = m["dir1"] or m["dir2"]
            if amount is None:
                return None
            if direction in {"meno", "less", "minus"}:
                amount = -amount
            intent = _last_set(reps=True, weight=True)
            intent.weight_delta_kg = amount
            return _ready(intent)

        m = _MULTI.match(s)
        if m and 1 <= int(m["n"]) <= MAX_SETS_PER_PHRASE:
            return _sets(matcher, m["ex"], int(m["n"]), reps=int(m["reps"]), weight=_dec(m["w"]))

        for pattern in (_SINGLE, _WEIGHT_FIRST):
            m = pattern.match(s)
            if m:
                return _sets(matcher, m["ex"], 1, reps=int(m["reps"]), weight=_dec(m["w"]))

        m = _REPS_ONLY.match(s)
        if m:
            return _sets(matcher, m["ex"], 1, reps=int(m["reps"]))

        m = _DURATION.match(s)
        if m:
            value = _dec(m["v"])
            if value is None:
                return None
            seconds = int(value * 60) if m["unit"] == "min" else int(value)
            return _sets(matcher, m["ex"], 1, duration=seconds)

        return None


def _ready(*intents: ProviderIntent) -> ProviderInterpretation:
    return ProviderInterpretation(status="ready", intents=list(intents))


def _last_set(*, reps: bool = False, weight: bool = False) -> ProviderIntent:
    return ProviderIntent(type="record_set", use_last_reps=reps, use_last_weight=weight)


def _sets(
    matcher: ExerciseMatcher,
    phrase: str,
    count: int,
    *,
    reps: Optional[int] = None,
    weight: Optional[Decimal] = None,
    duration: Optional[int] = None,
) -> Optional[ProviderInterpretation]:
    phrase = _PREFIX.sub("", phrase.strip()).strip()
    name: Optional[str] = None
    if phrase:
        name = matcher.match(phrase)
        if name is None:
            return None  # unknown exercise words: let the LLM (or "unknown") handle it
    if reps is not None and reps <= 0:
        return None
    intents: list[ProviderIntent] = []
    if name and matcher.has_session and not matcher.on_session(name):
        intents.append(ProviderIntent(type="add_exercise", query=name))
    for _ in range(count):
        intents.append(
            ProviderIntent(
                type="record_set",
                exercise_query=name,
                reps=reps,
                weight_kg=weight,
                duration_seconds=duration,
            )
        )
    return _ready(*intents)
