"""Tests that ADR 0023 and the README say what the editor shows of steps on models of their own."""

from pathlib import Path

PROJECT_ROOT = Path(__file__).parents[1]

ADR = PROJECT_ROOT / "docs" / "adrs" / "0023-steps-that-run-on-models-of-their-own.md"

ADRS = PROJECT_ROOT / "docs" / "adrs" / "README.md"

README = PROJECT_ROOT / "README.md"

WEB = PROJECT_ROOT / "web" / "src"

SECTION = "Run on a model other than"

LOCKED = "it names this step"

SHOWN = "On a model other than"

PASSED = "Passed over"

ADR_LINK = (
    "https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/"
    "0023-steps-that-run-on-models-of-their-own.md"
)

CORE_ADR_LINK = (
    "https://github.com/EldritchInc/azathoth/blob/main/docs/adrs/"
    "0171-let-a-step-run-on-a-model-other-than-the-ones-it-checks.md"
)


def flat(path: Path) -> str:
    """Return a file's text with its lines joined, as it reads."""

    return " ".join(path.read_text(encoding="utf-8").split())


def test_the_editor_uses_the_words_the_docs_quote() -> None:
    form = flat(WEB / "components" / "StepForm.tsx")

    assert f'title="{SECTION}"' in form
    assert LOCKED in form
    assert f'term="{SHOWN}"' in flat(WEB / "components" / "WorkflowSteps.tsx")
    assert f'title="{SHOWN}"' in flat(WEB / "components" / "StepInspector.tsx")
    assert f"{PASSED} " in flat(WEB / "components" / "StepRunPanel.tsx")


def test_the_adr_records_the_choice_and_azathoths_decision_it_rests_on() -> None:
    adr = flat(ADR)

    for words in (SECTION, LOCKED, SHOWN, PASSED):
        assert f'"{words}"' in adr, words

    assert "`distinct_from`" in adr
    assert "`passed_over`" in adr
    assert "(ADR 0007)" in adr
    assert CORE_ADR_LINK in adr
    assert f"({ADR.name})" in flat(ADRS)


def test_the_readme_says_what_the_choice_does_and_links_the_adr() -> None:
    readme = flat(README)

    for words in (SECTION, LOCKED, SHOWN, PASSED):
        assert f'"{words}"' in readme, words

    assert ADR_LINK in readme
