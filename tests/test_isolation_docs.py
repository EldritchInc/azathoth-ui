"""Tests that ADR 0022 and the README say what the editor asks of a step's child workflows."""

from pathlib import Path

PROJECT_ROOT = Path(__file__).parents[1]

ADR = PROJECT_ROOT / "docs" / "adrs" / "0022-where-a-steps-child-workflows-run.md"

README = PROJECT_ROOT / "README.md"

STEP_FORM = PROJECT_ROOT / "web" / "src" / "components" / "StepForm.tsx"

DOCUMENTS = PROJECT_ROOT / "web" / "src" / "documents.ts"

LABEL = "Run each child in its own process"

WORDS = "each in its own process"

ADR_LINK = (
    "https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/"
    "0022-where-a-steps-child-workflows-run.md"
)

CORE_ADR_LINK = (
    "https://github.com/EldritchInc/azathoth/blob/main/docs/adrs/"
    "0159-run-child-workflows-in-their-parents-process.md"
)


def flat(path: Path) -> str:
    """Return a file's text with its lines joined, as it reads."""

    return " ".join(path.read_text(encoding="utf-8").split())


def test_the_editor_asks_with_the_words_the_docs_quote() -> None:
    assert LABEL in flat(STEP_FORM)
    assert f'ISOLATED_WORDS = "{WORDS}"' in flat(DOCUMENTS)


def test_the_adr_records_the_choice_and_azathoths_decision_it_rests_on() -> None:
    adr = flat(ADR)

    assert f'"{LABEL}"' in adr
    assert f'"{WORDS}"' in adr
    assert '`"runtime": "process"`' in adr
    assert CORE_ADR_LINK in adr


def test_the_readme_says_what_the_choice_does_and_links_the_adr() -> None:
    readme = flat(README)

    assert f'"{LABEL}"' in readme
    assert f'"{WORDS}"' in readme
    assert ADR_LINK in readme
