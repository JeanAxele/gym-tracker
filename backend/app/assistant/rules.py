"""Rule-based interpreter for common gym phrases (Italian + English).

Runs before the LLM: free, instant, deterministic. It returns the same closed
`ProviderInterpretation` the OpenAI provider returns, so everything after it
(resolvers, previews, execute) is unchanged. It never invents ids: exercises
are mapped to *catalog names* taken from the request context.

Anything it does not fully understand returns ``None`` and is left to the LLM
(when an API key is configured) — a wrong guess is worse than a fallback.
A recognised command whose exercise is not in the user's catalog returns
status "unknown" with a spoken-friendly message (the LLM may still try).

Covered:
  - "panca piana 3 serie da 10 a 60 kg", "squat 3x8 a 100", "3 serie da 12"
  - "trazioni 8" (bodyweight exercises only), "panca 5 a cento e dieci", "62 e 5"
  - "panca 10 a 60", "60 kg per 10", "trazioni 8 ripetizioni", "plank 60 secondi"
  - "10 ripetizioni di panca a 60 chili", "3 serie di panca da 10 a 60"
  - "plank 3 serie da un minuto e mezzo", "corsa 5 chilometri"
  - "aggiungi stacco da terra", "aggiungi panca 3 serie da 10 a 60", "aggiungi una serie"
  - "altra serie", "stesso peso", "8 con lo stesso peso", "5 chili in più"
  - "fine allenamento"
"""

from __future__ import annotations

import re
import unicodedata
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

from app.assistant.models import MissingExercise, ProviderIntent, ProviderInterpretation

MAX_SETS_PER_PHRASE = 7  # + one add_exercise stays within ASSISTANT_MAX_COMMANDS (8)

# Italian gym vocabulary → English exercise names (one or several, tried in
# order). Targets are matched loosely against the user's *own* catalog
# ("Pull Up" finds "Pull Ups", "Leg Press" finds "Machine Leg Press (incline)"),
# so personal catalogs with custom names work too.
ALIASES: dict[str, Any] = {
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
    "pressa orizzontale": "Leg Press",
    "curl martello": "Hammer Curl",
    "hammer": "Hammer Curl",
    "curl manubri alternati": ("Dumbbell Alternating Biceps Curl", "Dumbbell Curl"),
    "curl alternato": ("Dumbbell Alternating Biceps Curl", "Dumbbell Curl"),
    "stacco manubri": "Dumbbell Deadlift",
    "parallele": ("Bar Dips", "Dips"),
    "dip": ("Bar Dips", "Dips"),
    "dips": ("Bar Dips", "Dips"),
    "dip macchina": "Machine Dips",
    "trazioni assistite": ("Pull-ups (Supported Machine)", "Assisted Pull Up"),
    "trazioni macchina": ("Pull-ups (Supported Machine)", "Assisted Pull Up"),
    "addominali": ("Abs Crunch", "Crunch"),
    "crunch": ("Abs Crunch", "Crunch"),
    "cyclette": ("Bike Indoor", "Stationary Bike"),
    "bici": ("Bike Indoor", "Stationary Bike"),
    "tapis roulant": ("Treadmill", "Treadmil"),
    "camminata": ("Indoor Walking", "Walking"),
    "pulley": ("Pulley Machine",),
    "corda pulley": ("Pulley Machine Rope",),
    "croci": ("Shoulder Fly", "Chest Fly"),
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
    "round": "sets", "rounds": "sets", "ripresa": "sets", "riprese": "sets",
    "secondi": "sec", "secondo": "sec", "sec": "sec", "seconds": "sec", "second": "sec",
    "minuti": "min", "minuto": "min", "min": "min", "minutes": "min", "minute": "min",
    "km": "km", "chilometri": "km", "chilometro": "km", "kilometers": "km", "kilometer": "km",
    "metri": "meters", "metro": "meters", "meters": "meters", "meter": "meters",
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


_IT_HUNDREDS = re.compile(r"(due|tre|quattro|cinque|sei|sette|otto|nove)?cento")


def italian_number(word: str) -> Optional[int]:
    """0-999 in words: "sessanta", "ventotto", "centottanta", "duecentoventi"."""
    if word in _IT_UNITS and word not in {"un"}:
        return _IT_UNITS[word]
    hundreds = _IT_HUNDREDS.match(word)
    if hundreds:
        value = 100 * _IT_UNITS.get(hundreds[1], 1)
        rest = word[hundreds.end():]
        if not rest:
            return value
        # elision: "centotto", "centottanta" share one "o"
        tail = italian_number(f"o{rest}" if rest.startswith("tt") else rest)
        return value + tail if tail and tail < 100 else None
    for tens_word, tens in _IT_TENS.items():
        # elision: "ventuno", "trentotto" drop the final vowel
        for stem in (tens_word, tens_word[:-1]):
            if word.startswith(stem):
                tail_word = word[len(stem):]
                if not tail_word:
                    return tens
                unit = _IT_UNITS.get(tail_word)
                if unit is not None and 0 < unit < 10:
                    return tens + unit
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
    return _join_split_measures(" ".join(out))


_NO_LOAD = "a corpo libero|corpo libero|senza peso|senza pesi|(?:at |with )?(?:my )?bodyweight|no weight"


def _join_split_measures(s: str) -> str:
    """One measure said in two parts: "1 min e mezzo" → "90 sec", "2 kg e mezzo" → "2.5 kg"."""
    s = re.sub(r"\b(\d+) (?:virgola|punto|point) (\d{1,2})\b", r"\1.\2", s)  # "62 virgola 5"
    # "cento e dieci" → 110, unless the second number has its own unit
    s = re.sub(
        r"\b([1-9]00) e ([1-9]\d)\b(?! (?:reps|sets|sec|min|x)\b)", lambda m: str(int(m[1]) + int(m[2])), s
    )
    # "62 e 5" → 62.5: only after 2 and 7, where the plates make a half kilo likely
    s = re.sub(r"\b(a|con|at|with) (\d*[27]) e 5(?= kg$|$)", r"\1 \2.5", s)
    # "trazioni 10 a corpo libero": no load, so the number can only be the reps
    s = re.sub(rf"\b(\d+)(?: reps)? (?:{_NO_LOAD})$", r"\1 reps", s)
    s = re.sub(r"\bmezzo min\b", "30 sec", s)
    s = re.sub(r"\b(\d+) (kg|km) e mezzo\b", r"\1.5 \2", s)
    s = re.sub(r"\b(\d+) min e mezzo\b", lambda m: f"{int(m[1]) * 60 + 30} sec", s)
    return re.sub(
        r"\b(\d+) min (?:e )?([1-5]?\d)(?: sec\b|$)",
        lambda m: f"{int(m[1]) * 60 + int(m[2])} sec",
        s,
    )


def _phrase_key(text: str) -> str:
    words = [w for w in _strip_accents(text.lower()).replace("-", " ").split() if w not in _STOP]
    return " ".join(words)


_PREFIX = re.compile(
    r"^(?:(?:ho fatto|ho finito|fatto|fatte|registra|segna|metti|log|record|did|done)(?:\s+|$))+"
)


def _loose(text: str, *, drop_brackets: bool = False) -> str:
    """Spacing/plural/punctuation-insensitive key: "Pull-ups" = "pull ups" = "Pull Up"."""
    s = _strip_accents(text.lower())
    if drop_brackets:
        s = re.sub(r"\([^)]*\)", " ", s)
    words = [w for w in re.split(r"[^a-z0-9]+", s) if w and w not in _STOP]
    words = [w[:-1] if len(w) >= 3 and w.endswith("s") and not w.endswith("ss") else w for w in words]
    return "".join(words)


# Catalog names, as `_loose` writes them, usually done without a load.
_BODYWEIGHT = {
    "pullup", "chinup", "pushup", "dip", "bardip", "crunch", "abscrunch", "situp", "hanginglegraise", "burpee",
}
MAX_BARE_REPS = 100


class ExerciseMatcher:
    """Map a spoken exercise phrase to a name from the user's catalog (context).

    Levels, first unique hit wins: exact name/synonym → loose key → loose key
    without "(…)" → the wanted key contained in exactly one catalog name.
    Italian aliases are tried the same way with their English target names.
    """

    def __init__(self, context: dict[str, Any]) -> None:
        catalog = [row for row in context.get("catalog") or [] if row.get("name")]
        self.exact: dict[str, str] = {}
        self.labels: list[tuple[str, str, str]] = []  # (loose, loose_no_brackets, name)
        for row in catalog:
            name = row["name"]
            for label in [name, *(row.get("synonyms") or [])]:
                self.exact.setdefault(_phrase_key(label), name)
                self.labels.append((_loose(label), _loose(label, drop_brackets=True), name))
        session = context.get("session") or {}
        self.session_names = {
            _phrase_key(row["name"]) for row in session.get("exercises") or [] if row.get("name")
        }
        self.has_session = bool(context.get("has_explicit_session"))

    def _unique(self, names: list[str]) -> Optional[str]:
        distinct = list(dict.fromkeys(names))
        return distinct[0] if len(distinct) == 1 else None

    def _find(self, wanted: str) -> Optional[str]:
        hit = self.exact.get(_phrase_key(wanted))
        if hit:
            return hit
        key = _loose(wanted)
        if not key:
            return None
        bare = _loose(wanted, drop_brackets=True)
        for candidates in (
            [name for full, _, name in self.labels if full == key],
            [name for _, short, name in self.labels if short == bare],
            [name for _, short, name in self.labels if len(bare) >= 4 and bare in short],
        ):
            hit = self._unique(candidates)
            if hit:
                return hit
        return None

    def match(self, phrase: str) -> Optional[str]:
        if not _phrase_key(phrase):
            return None
        alias = ALIASES.get(_phrase_key(phrase))
        if alias is None:
            alias = next(
                (v for k, v in ALIASES.items() if _phrase_key(k) == _phrase_key(phrase)), None
            )
        targets = (alias,) if isinstance(alias, str) else tuple(alias or ())
        # The user's own words first (catalog names/synonyms), then the alias targets.
        for wanted in (phrase, *targets):
            hit = self._find(wanted)
            if hit:
                return hit
        return None

    def on_session(self, name: str) -> bool:
        return _phrase_key(name) in self.session_names


_NUM = r"\d+(?:\.\d+)?"
_INT = r"\d+"
_WEIGHT_SEP = r"(?:a|con|at|with|da|per|x|for)"

_FINISH = re.compile(
    r"^(?:(?:fine|termina|chiudi|finisci|concludi)(?: l)? allenamento"
    r"|allenamento (?:finito|terminato|concluso)"
    r"|(?:ho )?(?:finito|terminato|concluso)(?: l)? allenamento"
    r"|(?:finish|end)(?: the)? workout|workout (?:done|finished))$"
)
_ADD = re.compile(r"^(?:aggiungi|inserisci|add)\s+(?P<ex>.+)$")
_ANOTHER = re.compile(r"^(?:(?:un )?altra|ancora(?: 1)?|another|one more)(?: sets)?(?: uguale)?$")
# "un'altra serie da 10 a 60": what matters is what follows.
_ANOTHER_WITH_VALUES = re.compile(r"^(?:(?:un )?altra|ancora 1|another) sets (?:da |di |of )?(?=\d)")
_SAME_ALL = re.compile(r"^(?:stesso peso|same weight|stessa cosa|uguale)$")
_REPS_SAME_WEIGHT = re.compile(
    rf"^(?P<reps>{_INT})(?: reps)? (?:con |a |with )?(?:lo |the )?(?:stesso peso|same weight)$"
)
_SAME_WEIGHT_REPS = re.compile(
    rf"^(?:con |with )?(?:lo |the )?(?:stesso peso|same weight)(?: per| x| for)? (?P<reps>{_INT})(?: reps)?$"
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
# "squat 4 per 8": 4x8, or 4 reps at 8 kg? Never log a guess.
_SETS_BY_REPS = re.compile(rf"{_INT} (?:per|for) {_NUM}$")
_WEIGHT_FIRST = re.compile(
    rf"^(?P<ex>.*?)\s*(?P<w>{_NUM}) kg (?:per|x|for|da) (?P<reps>{_INT})(?: reps)?$"
)
# "panca 60 chili 3 serie da 10", "panca 60 kg 3x10"
_MULTI_WEIGHT_FIRST = re.compile(
    rf"^(?P<ex>.*?)\s*(?P<w>{_NUM}) kg (?:per )?(?P<n>{_INT}) "
    rf"(?:sets(?: (?:da|di|of|x|per))?|x|by) (?P<reps>{_INT})(?: reps)?$"
)
# "3 serie di panca da 10 a 60", "3 serie da 10 di panca a 60"
_MULTI_NAMED = re.compile(
    rf"^(?P<n>{_INT}) sets (?:di|of) (?P<ex>\D+?) (?:da|di|of|x|per) (?P<reps>{_INT})(?: reps)?"
    rf"(?: {_WEIGHT_SEP} (?P<w>{_NUM})(?: kg)?)?$"
)
_MULTI_NAMED_LAST = re.compile(
    rf"^(?P<n>{_INT}) sets (?:da|di|of|x|per) (?P<reps>{_INT})(?: reps)? (?:di|of) (?P<ex>\D+?)"
    rf"(?: (?:a|con|at|with) (?P<w>{_NUM})(?: kg)?)?$"
)
# "10 ripetizioni di panca a 60"
_SINGLE_NAMED = re.compile(
    rf"^(?P<reps>{_INT}) reps (?:di|of) (?P<ex>\D+?)(?: (?:a|con|at|with) (?P<w>{_NUM})(?: kg)?)?$"
)
# Both units said: "60 chili 10 ripetizioni", "panca 10 ripetizioni 60 chili", "4x8 100 kg"
_UNITS_WEIGHT_FIRST = re.compile(rf"^(?P<ex>.*?)\s*(?P<w>{_NUM}) kg (?P<reps>{_INT}) reps$")
_UNITS_REPS_FIRST = re.compile(rf"^(?P<ex>.*?)\s*(?P<reps>{_INT}) reps (?P<w>{_NUM}) kg$")
_MULTI_KG = re.compile(
    rf"^(?P<ex>.*?)\s*(?P<n>{_INT}) (?:sets(?: (?:da|di|of|x|per))?|x|by) "
    rf"(?P<reps>{_INT})(?: reps)? (?P<w>{_NUM}) kg$"
)
_MULTI_MEASURE = re.compile(
    rf"^(?P<ex>.*?)\s*(?P<n>{_INT}) (?:sets(?: (?:da|di|of|x|per))?|x|by) "
    rf"(?P<v>{_NUM}) (?P<unit>sec|min|km|meters)(?: (?:a|con|at|with) (?P<w>{_NUM})(?: kg)?)?$"
)
_REPS_ONLY = re.compile(rf"^(?P<ex>.*?)\s*(?P<reps>{_INT}) reps$")
# "trazioni 8", "8 trazioni": see _BODYWEIGHT
_BARE_REPS = re.compile(rf"^(?:(?P<ex>\D+) (?P<reps>{_INT})|(?P<reps2>{_INT}) (?P<ex2>\D+))$")
_DURATION = re.compile(rf"^(?P<ex>.*?)\s*(?P<v>{_NUM}) (?P<unit>sec|min|km|meters)$")


_LEFTOVER = re.compile(r"\b(?:sets|reps|kg|sec|min|km|meters|x)\b")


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
            if name:
                return _ready(ProviderIntent(type="add_exercise", query=name))
            if m["ex"] == "1 sets":  # "aggiungi una serie"
                return _ready(_last_set(reps=True, weight=True))
            # "aggiungi panca 3 serie da 10 a 60": the exercise and its sets in one phrase.
            with_sets = self.interpret(m["ex"], context)
            if with_sets is not None or _LEFTOVER.search(m["ex"]):
                return with_sets
            return _not_found(m["ex"], context)

        if _ANOTHER.match(s) or _SAME_ALL.match(s):
            return _ready(_last_set(reps=True, weight=True))

        m = _REPS_SAME_WEIGHT.match(s) or _SAME_WEIGHT_REPS.match(s)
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

        spoken = _PREFIX.sub("", s)  # "ho fatto 10 ripetizioni di panca"
        spoken = _ANOTHER_WITH_VALUES.sub("", spoken)
        for pattern in (_MULTI_WEIGHT_FIRST, _MULTI, _MULTI_KG, _MULTI_NAMED, _MULTI_NAMED_LAST):
            m = pattern.match(spoken)
            if m and 1 <= int(m["n"]) <= MAX_SETS_PER_PHRASE:
                return _sets(
                    matcher, context, m["ex"], int(m["n"]), reps=int(m["reps"]), weight=_dec(m["w"])
                )

        m = _MULTI_MEASURE.match(spoken)
        if m and 1 <= int(m["n"]) <= MAX_SETS_PER_PHRASE:
            return _sets(
                matcher, context, m["ex"], int(m["n"]), weight=_dec(m["w"]), **_measure(m)
            )

        for pattern in (
            _SINGLE_NAMED, _UNITS_WEIGHT_FIRST, _UNITS_REPS_FIRST, _SINGLE, _WEIGHT_FIRST
        ):
            m = pattern.match(spoken)
            if m and pattern is _SINGLE and _SETS_BY_REPS.search(spoken):
                return None
            if m:
                return _sets(
                    matcher, context, m["ex"], 1, reps=int(m["reps"]), weight=_dec(m["w"])
                )

        m = _REPS_ONLY.match(s)
        if m:
            return _sets(matcher, context, m["ex"], 1, reps=int(m["reps"]))

        m = _DURATION.match(s)
        if m:
            return _sets(matcher, context, m["ex"], 1, **_measure(m))

        # A number alone is the reps only where a load is the exception: "panca 8" stays unknown.
        m = _BARE_REPS.match(spoken)
        if m:
            name, reps = matcher.match(m["ex"] or m["ex2"]), int(m["reps"] or m["reps2"])
            if name and _loose(name) in _BODYWEIGHT and reps <= MAX_BARE_REPS:
                return _sets(matcher, context, name, 1, reps=reps)

        return None


def _measure(m: re.Match) -> dict[str, int]:
    """Duration in seconds or distance in meters, from the `v` and `unit` groups."""
    field, factor = {
        "sec": ("duration", 1),
        "min": ("duration", 60),
        "meters": ("distance", 1),
        "km": ("distance", 1000),
    }[m["unit"]]
    return {field: int(Decimal(m["v"]) * factor)}


def _ready(*intents: ProviderIntent) -> ProviderInterpretation:
    return ProviderInterpretation(status="ready", intents=list(intents))


def _last_set(*, reps: bool = False, weight: bool = False) -> ProviderIntent:
    return ProviderIntent(type="record_set", use_last_reps=reps, use_last_weight=weight)


def _not_found(phrase: str, context: dict[str, Any]) -> ProviderInterpretation:
    """Command understood, exercise not in the user's catalog. Status "unknown"
    so the hybrid provider can still ask the LLM when a key is configured."""
    spoken = phrase.strip()
    if str(context.get("locale") or "it").startswith("en"):
        message = f"I can't find {spoken} in your exercises. Add it in the app first."
    else:
        message = f"Non trovo {spoken} tra i tuoi esercizi. Aggiungilo prima nell'app."
    name = re.sub(r"^(?:il|lo|la|l|i|gli|le|un|una|the|a|an) ", "", spoken)
    return MissingExercise(message=message, exercise=name)


def _sets(
    matcher: ExerciseMatcher,
    context: dict[str, Any],
    phrase: str,
    count: int,
    *,
    reps: Optional[int] = None,
    weight: Optional[Decimal] = None,
    duration: Optional[int] = None,
    distance: Optional[int] = None,
) -> Optional[ProviderInterpretation]:
    phrase = _PREFIX.sub("", phrase.strip()).strip()
    if re.search(r"\d", phrase) or _LEFTOVER.search(phrase):
        return None  # leftover numbers/units: the phrase did not really fit the pattern
    if not _phrase_key(phrase):
        phrase = ""  # only small words: "con 60 chili 10 ripetizioni"
    name: Optional[str] = None
    if phrase:
        name = matcher.match(phrase)
        if name is None:
            return _not_found(phrase, context)
    if any(value is not None and value <= 0 for value in (reps, duration, distance)):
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
                distance_meters=distance,
            )
        )
    return _ready(*intents)
