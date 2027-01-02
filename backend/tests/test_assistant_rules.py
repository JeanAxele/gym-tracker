"""Rule-based assistant interpreter (no LLM) + hybrid provider fallback."""

from __future__ import annotations

from decimal import Decimal

import pytest

from app.assistant import service as assistant_service
from app.assistant.models import ProviderInterpretation
from app.assistant.provider import HybridProvider
from app.assistant.rate_limit import reset as reset_rate_limit
from app.assistant.rules import RuleBasedProvider, italian_number, normalize_utterance
from app.core.config import get_settings
from tests.helpers import empty_workout, get_workout, ok

CATALOG = [
    {"name": "Bench Press", "synonyms": ["Bench", "Flat Bench Press"]},
    {"name": "Deadlift", "synonyms": ["Conventional Deadlift"]},
    {"name": "Back Squat", "synonyms": ["Squat", "Barbell Squat"]},
    {"name": "Pull Up", "synonyms": ["Pullup"]},
    {"name": "Plank", "synonyms": ["Front Plank"]},
    {"name": "Romanian Deadlift", "synonyms": ["RDL"]},
]


def ctx(session=("Bench Press",)):
    return {
        "locale": "it",
        "has_explicit_session": True,
        "session": {"exercises": [{"name": n} for n in session]},
        "catalog": CATALOG,
    }


rules = RuleBasedProvider()


def types(result):
    return [i.type for i in result.intents]


@pytest.fixture(autouse=True)
def _reset_assistant_limit():
    reset_rate_limit()
    yield
    reset_rate_limit()


def test_numbers_and_units_are_normalized():
    assert italian_number("sessanta") == 60
    assert italian_number("ventotto") == 28
    assert italian_number("trentuno") == 31
    assert italian_number("centoventi") == 120
    assert normalize_utterance("Panca: 3 serie da dieci a sessanta chili") == (
        "panca 3 sets da 10 a 60 kg"
    )
    assert normalize_utterance("62,5 kg") == "62.5 kg"
    assert normalize_utterance("sessanta e mezzo") == "60.5"
    assert normalize_utterance("60 e mezzo") == "60.5"
    assert normalize_utterance("squat 3x8") == "squat 3 x 8"


def test_multi_set_phrase_for_exercise_on_session():
    result = rules.interpret("panca piana 3 serie da 10 a 60 kg", ctx())
    assert types(result) == ["record_set"] * 3
    assert {i.exercise_query for i in result.intents} == {"Bench Press"}
    assert result.intents[0].reps == 10
    assert result.intents[0].weight_kg == Decimal("60")


def test_multi_set_phrase_adds_missing_exercise_first():
    result = rules.interpret("stacco da terra 3 serie da 5 con 100 chili", ctx())
    assert types(result) == ["add_exercise", "record_set", "record_set", "record_set"]
    assert result.intents[0].query == "Deadlift"


@pytest.mark.parametrize(
    "text,reps,weight",
    [
        ("panca 10 a 60", 10, Decimal("60")),
        ("panca 10 ripetizioni con 62,5 chili", 10, Decimal("62.5")),
        ("ho fatto 8 a 70", 8, Decimal("70")),
        ("60 kg per 10", 10, Decimal("60")),
        ("bench 12 at 50 kilos", 12, Decimal("50")),
        ("panca 10 da 60", 10, Decimal("60")),  # one set, NOT 10 sets of 60
    ],
)
def test_single_set(text, reps, weight):
    result = rules.interpret(text, ctx())
    assert types(result) == ["record_set"]
    assert result.intents[0].reps == reps
    assert result.intents[0].weight_kg == weight


def test_short_form_and_number_words():
    result = rules.interpret("squat tre per otto a cento", ctx(session=("Back Squat",)))
    # "3 per 8" without "serie" is ambiguous (3x8 or 3 reps at 8?): left to the LLM.
    assert result is None
    result = rules.interpret("squat 3x8 a 100", ctx(session=("Back Squat",)))
    assert types(result) == ["record_set"] * 3
    assert result.intents[0].reps == 8


def test_reps_only_and_duration():
    result = rules.interpret("trazioni 8 ripetizioni", ctx())
    assert types(result) == ["add_exercise", "record_set"]
    assert result.intents[1].reps == 8 and result.intents[1].weight_kg is None
    result = rules.interpret("plank un minuto", ctx(session=("Plank",)))
    assert result.intents[0].duration_seconds == 60


@pytest.mark.parametrize(
    "text,count,reps,weight",
    [
        ("ho fatto 10 ripetizioni di panca a 60 chili", 1, 10, "60"),
        ("10 ripetizioni di panca piana", 1, 10, None),
        ("60 chili 10 ripetizioni", 1, 10, "60"),
        ("panca 10 ripetizioni 60 chili", 1, 10, "60"),
        ("3 serie di panca da 10 a 60", 3, 10, "60"),
        ("tre serie da dieci di panca piana a sessanta chili", 3, 10, "60"),
        ("panca 4x8 100 kg", 4, 8, "100"),
    ],
)
def test_natural_word_order(text, count, reps, weight):
    result = rules.interpret(text, ctx())
    assert types(result) == ["record_set"] * count
    assert result.intents[0].reps == reps
    assert result.intents[0].weight_kg == (Decimal(weight) if weight else None)


@pytest.mark.parametrize(
    "text,count,seconds",
    [
        ("plank un minuto e mezzo", 1, 90),
        ("plank un minuto e 30", 1, 90),
        ("plank 1 minuto e 15 secondi", 1, 75),
        ("plank mezzo minuto", 1, 30),
        ("plank 3 serie da 60 secondi", 3, 60),
        ("plank 3 serie da un minuto e mezzo", 3, 90),
    ],
)
def test_durations(text, count, seconds):
    result = rules.interpret(text, ctx(session=("Plank",)))
    assert types(result) == ["record_set"] * count
    assert result.intents[0].duration_seconds == seconds
    assert result.intents[0].reps is None


@pytest.mark.parametrize(
    "text,meters",
    [("treadmill 5 chilometri", 5000), ("treadmill 2,5 km", 2500), ("treadmill 800 metri", 800)],
)
def test_distances(text, meters):
    context = {**ctx(session=("Treadmill",)), "catalog": [{"name": "Treadmill", "synonyms": []}]}
    result = rules.interpret(text, context)
    assert types(result) == ["record_set"]
    assert result.intents[0].distance_meters == meters


@pytest.mark.parametrize(
    "text,name,count,seconds",
    [
        ("sacco 3 round da 3 minuti", "Heavy Bag", 3, 180),
        ("boxe a vuoto 2 riprese da 2 minuti", "Shadow Boxing", 2, 120),
        ("salto con la corda 5 minuti", "Jump Rope", 1, 300),
        ("allungamento femorali 30 secondi", "Hamstring Stretch", 1, 30),
    ],
)
def test_boxing_and_stretching(text, name, count, seconds):
    from app.seed.exercises_seed import PREDEFINED_EXERCISES

    catalog = [{"name": e["name"], "synonyms": e.get("synonyms", [])} for e in PREDEFINED_EXERCISES]
    result = rules.interpret(text, {**ctx(session=(name,)), "catalog": catalog})
    assert types(result) == ["record_set"] * count
    assert result.intents[0].duration_seconds == seconds


@pytest.mark.parametrize(
    "word,value",
    [("centotto", 108), ("centottanta", 180), ("centottantacinque", 185), ("centoottanta", 180),
     ("duecento", 200), ("duecentoventi", 220), ("trecentocinque", 305), ("cento", 100)],
)
def test_numbers_above_one_hundred(word, value):
    assert italian_number(word) == value


@pytest.mark.parametrize("text", ["panca 10 a 62 virgola 5", "panca dieci a sessantadue punto cinque"])
def test_spoken_decimal_separator(text):
    assert rules.interpret(text, ctx()).intents[0].weight_kg == Decimal("62.5")


@pytest.mark.parametrize(
    "text,reps,weight",
    [
        ("panca 5 a cento e dieci", 5, "110"),
        ("panca 5 a 100 e 20 chili", 5, "120"),
        ("stacco 3 a duecento e dieci", 3, "210"),
        ("panca 10 a 62 e 5", 10, "62.5"),
        ("panca dieci a sessantasette e cinque chili", 10, "67.5"),
    ],
)
def test_a_weight_said_in_two_parts(text, reps, weight):
    last = rules.interpret(text, ctx()).intents[-1]
    assert (last.reps, last.weight_kg) == (reps, Decimal(weight))


@pytest.mark.parametrize("text", ["panca a 100 e 10 ripetizioni", "panca 5 a cento dieci", "panca 10 a 60 e 5"])
def test_two_numbers_that_may_not_be_one_weight_are_never_guessed(text):
    """"60 e 5" can be 65 or 60.5, "100 e 10 ripetizioni" can be 100 kg for 10 reps."""
    assert rules.interpret(text, ctx()) is None


@pytest.mark.parametrize("text", ["trazioni 8", "8 trazioni", "ho fatto 8 trazioni", "ho fatto trazioni otto"])
def test_a_bare_number_is_the_reps_of_a_bodyweight_exercise(text):
    result = rules.interpret(text, ctx())
    assert types(result) == ["add_exercise", "record_set"]
    assert (result.intents[1].reps, result.intents[1].weight_kg) == (8, None)


@pytest.mark.parametrize("text", ["panca 8", "8 panca", "plank 60", "trazioni 500", "8"])
def test_a_bare_number_is_not_guessed_for_the_others(text):
    assert rules.interpret(text, ctx()) is None


@pytest.mark.parametrize(
    "text,kinds,reps,weight",
    [
        ("aggiungi panca 3 serie da 10 a 60 chili", ["record_set"] * 3, 10, "60"),
        ("aggiungi stacco 2 serie da 5 a 100", ["add_exercise"] + ["record_set"] * 2, 5, "100"),
        ("aggiungi una serie da 8 a 70", ["record_set"], 8, "70"),
        ("panca 60 chili 3 serie da 10", ["record_set"] * 3, 10, "60"),
        ("un'altra serie da 10 a 60", ["record_set"], 10, "60"),
        ("panca 60 kg 3x10", ["record_set"] * 3, 10, "60"),
        ("con 60 chili 10 ripetizioni", ["record_set"], 10, "60"),
    ],
)
def test_add_with_sets_and_weight_said_first(text, kinds, reps, weight):
    result = rules.interpret(text, ctx())
    assert result.status == "ready", result.message
    assert types(result) == kinds
    assert (result.intents[-1].reps, result.intents[-1].weight_kg) == (reps, Decimal(weight))


@pytest.mark.parametrize("text", ["aggiungi una serie", "aggiungi un'altra serie", "add another set"])
def test_adding_a_set_repeats_the_last_one(text):
    result = rules.interpret(text, ctx())
    assert types(result) == ["record_set"]
    assert result.intents[0].use_last_reps and result.intents[0].use_last_weight


@pytest.mark.parametrize(
    "text", ["stesso peso 8 ripetizioni", "con lo stesso peso 8", "stesso peso per 8", "same weight 8 reps"]
)
def test_same_weight_said_before_the_reps(text):
    result = rules.interpret(text, ctx())
    assert types(result) == ["record_set"]
    assert result.intents[0].reps == 8
    assert result.intents[0].use_last_weight and not result.intents[0].use_last_reps


@pytest.mark.parametrize(
    "text,count,reps",
    [
        ("panca 10 a corpo libero", 1, 10),
        ("10 ripetizioni a corpo libero", 1, 10),
        ("panca 3 serie da 8 senza peso", 3, 8),
        ("bench press 12 reps bodyweight", 1, 12),
    ],
)
def test_reps_without_a_load(text, count, reps):
    sets = RuleBasedProvider().interpret(text, ctx()).intents
    assert [(s.type, s.reps, s.weight_kg) for s in sets] == [("record_set", reps, None)] * count


def test_a_missing_exercise_is_named_without_its_numbers():
    """The app offers to create it with exactly this name."""
    assert rules.interpret("aggiungi hip thrust 3 serie da 10 a 80", ctx()).exercise == "hip thrust"
    assert rules.interpret("aggiungi panca 45 gradi", ctx()).exercise == "panca 45 gradi"
    # Units but no exercise: not understood, never an exercise called "5 kg".
    assert rules.interpret("aggiungi 5 chili", ctx()) is None


def test_finished_the_workout_said_as_a_sentence():
    assert types(rules.interpret("ho finito l'allenamento", ctx())) == ["finish_session"]


def test_sets_by_reps_without_units_is_never_guessed():
    assert rules.interpret("squat 4 per 8", ctx(session=("Back Squat",))) is None


def test_incremental_phrases():
    another = rules.interpret("un'altra serie", ctx()).intents[0]
    assert another.use_last_reps and another.use_last_weight
    assert rules.interpret("ancora una serie", ctx()).intents[0].use_last_weight
    same = rules.interpret("8 con lo stesso peso", ctx()).intents[0]
    assert same.reps == 8 and same.use_last_weight and not same.use_last_reps
    more = rules.interpret("5 chili in più", ctx()).intents[0]
    assert more.weight_delta_kg == Decimal("5") and more.use_last_reps
    half = rules.interpret("2 chili e mezzo in più", ctx()).intents[0]
    assert half.weight_delta_kg == Decimal("2.5")
    less = rules.interpret("2,5 kg in meno", ctx()).intents[0]
    assert less.weight_delta_kg == Decimal("-2.5")


def test_add_and_finish():
    result = rules.interpret("aggiungi lo stacco rumeno", ctx())
    assert types(result) == ["add_exercise"] and result.intents[0].query == "Romanian Deadlift"
    assert types(rules.interpret("fine allenamento", ctx())) == ["finish_session"]
    assert types(rules.interpret("finish workout", ctx())) == ["finish_session"]


@pytest.mark.parametrize(
    "text,spoken",
    [
        ("hip thrust 3 serie da 10 a 80", "hip thrust"),
        ("aggiungi qualcosa di nuovo", "qualcosa di nuovo"),
    ],
)
def test_exercise_not_in_catalog_is_explained(text, spoken):
    result = rules.interpret(text, ctx())
    assert result.status == "unknown"
    assert result.message == f"Non trovo {spoken} tra i tuoi esercizi. Aggiungilo prima nell'app."
    assert result.exercise == spoken


# Shaped like a real personal catalog (custom names, no global seed).
PERSONAL = [
    {"name": n, "synonyms": []}
    for n in [
        "Deadlift", "Dumbbell Deadlift", "Pull Ups", "Pull-ups (Supported Machine)", "Push up",
        "Machine Leg Press (incline)", "Machine Leg Curl (prone)", "Hammer Curl", "Bar Dips",
        "Machine Dips", "Abs Crunch", "Bike Indoor", "Treadmil",
        "Dumbbell Alternating Biceps Curl (standing)",
    ]
]


@pytest.mark.parametrize(
    "spoken,expected",
    [
        ("trazioni", "Pull Ups"),
        ("pull ups", "Pull Ups"),
        ("trazioni assistite", "Pull-ups (Supported Machine)"),
        ("flessioni", "Push up"),
        ("stacco da terra", "Deadlift"),
        ("stacco con manubri", "Dumbbell Deadlift"),
        ("pressa", "Machine Leg Press (incline)"),
        ("leg press", "Machine Leg Press (incline)"),
        ("leg curl", "Machine Leg Curl (prone)"),
        ("curl martello", "Hammer Curl"),
        ("hammer curl", "Hammer Curl"),
        ("parallele", "Bar Dips"),
        ("dip alla macchina", "Machine Dips"),
        ("curl alternato", "Dumbbell Alternating Biceps Curl (standing)"),
        ("tapis roulant", "Treadmil"),
    ],
)
def test_matches_a_personal_catalog_with_custom_names(spoken, expected):
    context = {"locale": "it", "has_explicit_session": True, "session": {"exercises": []},
               "catalog": PERSONAL}
    result = rules.interpret(f"{spoken} 3 serie da 10 a 20 kg", context)
    assert result.status == "ready", result.message
    assert result.intents[0].query == expected


def test_personal_synonym_wins():
    catalog = [{"name": "Panca Smith", "synonyms": ["panca piana"]}, *CATALOG]
    context = {**ctx(session=()), "catalog": catalog}
    result = rules.interpret("panca piana 10 a 60", context)
    assert result.intents[0].query == "Panca Smith"


def test_curl_alone_is_ambiguous_on_personal_catalog():
    context = {"locale": "it", "has_explicit_session": True, "session": {"exercises": []},
               "catalog": PERSONAL}
    assert rules.interpret("curl 10 a 12", context).status == "unknown"


@pytest.mark.parametrize(
    "text",
    [
        "ciao come stai",
        "panca 9 serie da 10 a 60",  # more sets than one phrase may create
        "cancella l'ultima serie",  # deletes are never produced
    ],
)
def test_unsure_returns_none(text):
    assert rules.interpret(text, ctx()) is None


class _FakeLLM:
    def __init__(self):
        self.calls = []

    def interpret(self, text, context):
        self.calls.append(text)
        return ProviderInterpretation(status="unknown")


def test_hybrid_uses_llm_only_when_rules_fail(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "openai_api_key", "sk-test")
    llm = _FakeLLM()
    provider = HybridProvider(settings, llm=llm)
    assert provider.interpret("panca 10 a 60", ctx()).status == "ready"
    assert llm.calls == []
    provider.interpret("hip thrust 3 serie da 10 a 80", ctx())
    assert llm.calls == ["hip thrust 3 serie da 10 a 80"]


def test_hybrid_without_key_is_unknown_not_unavailable(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "openai_api_key", None)
    result = HybridProvider(settings).interpret("ciao come stai", ctx())
    assert result.status == "unknown"
    assert result.message == "Comando non riconosciuto"


def test_api_works_without_openai_key(client, user_a, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(assistant_service, "get_provider", HybridProvider)
    workout = empty_workout(client, user_a["headers"])
    body = ok(
        client.post(
            "/api/assistant/interpret",
            headers=user_a["headers"],
            json={
                "text": "panca piana 3 serie da 10 a 60 kg",
                "workout_id": workout["id"],
                "locale": "it",
            },
        )
    )
    assert body["status"] == "ready"
    assert [c["type"] for c in body["commands"]] == [
        "add_exercise",
        "record_set",
        "record_set",
        "record_set",
    ]
    executed = ok(
        client.post(
            "/api/assistant/execute",
            headers=user_a["headers"],
            json={"commands": [c["payload"] for c in body["commands"]]},
        )
    )
    assert executed["status"] == "executed"
    detail = get_workout(client, user_a["headers"], workout["id"])
    assert detail["exercises"][0]["exercise"]["name"] == "Bench Press"
    assert len(detail["exercises"][0]["sets"]) == 3


def test_api_names_the_missing_exercise(client, user_a, monkeypatch):
    """Voice mode uses it to offer creating the exercise."""
    monkeypatch.setattr(get_settings(), "openai_api_key", None)
    monkeypatch.setattr(assistant_service, "get_provider", HybridProvider)
    workout = empty_workout(client, user_a["headers"])

    def interpret(text):
        return ok(
            client.post(
                "/api/assistant/interpret",
                headers=user_a["headers"],
                json={"text": text, "workout_id": workout["id"], "locale": "it"},
            )
        )

    body = interpret("aggiungi la panca strana")
    assert (body["status"], body["reason"]) == ("unknown", "exercise_not_found")
    assert body["candidates"] == [{"name": "panca strana"}]
    assert interpret("ciao come stai")["reason"] is None
