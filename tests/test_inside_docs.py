"""Tests that ADR 0020 and the README say what the graph does with a step that runs a workflow.

The decision quotes the sizes and limits the web app holds: how wide an
opened step is and how tall, how deep steps open, how much of a title a
node shows, how long a constant shows whole, and how wide the details are.
"""

import re
from pathlib import Path

ROOT = Path(__file__).parents[1]

ADR = ROOT / "docs" / "adrs" / "0020-seeing-inside-a-step.md"

README = ROOT / "README.md"

COMPONENTS = ROOT / "web" / "src" / "components"

LINK = "https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/0020-seeing-inside-a-step.md"


def flat(
    document: Path,
) -> str:
    """Return a document with its lines joined, as prose reads across them."""

    return " ".join(document.read_text(encoding="utf-8").split())


def held(
    source: str,
    pattern: str,
) -> str:
    """Return what the web app's source holds where a pattern matches it, once."""

    found = re.findall(pattern, (COMPONENTS / source).read_text(encoding="utf-8"))

    assert len(found) == 1, (source, pattern)
    return str(found[0])


def test_the_decision_has_its_sections() -> None:
    text = ADR.read_text(encoding="utf-8")

    for section in ("## Status", "## Context", "## Decision", "## Consequences"):
        assert f"\n{section}\n" in text
    assert "\n## Alternatives Considered\n" in text
    assert all(len(line) <= 100 for line in text.splitlines())


def test_the_decision_quotes_how_large_an_opened_step_is_and_how_deep_steps_open() -> None:
    size = re.search(
        r"OPEN_SIZE: Size = \{ width: (\d+), height: (\d+) \}",
        (COMPONENTS / "opening.ts").read_text(encoding="utf-8"),
    )

    assert size is not None
    assert f"makes it {size[1]} by {size[2]} points" in flat(ADR)
    assert held("opening.ts", r"export const DEEPEST = (\d+);") == "3"
    assert "three workflows deep" in flat(ADR)


def test_the_decision_quotes_how_much_a_node_and_the_details_show() -> None:
    title = held("StepsGraph.tsx", r"const TITLE_LENGTH = (\d+);")
    value = held("StepInspector.tsx", r"const SHORT_VALUE = (\d+);")
    covers = held("StepsGraph.tsx", r"const BESIDE_COVERS = (\d+);")
    width = held("StepsGraph.module.css", r"width: min\((\d+)rem, calc\(100% - 1\.5rem\)\);")

    assert f"A node shows {title} characters of a title at most" in flat(ADR)
    assert f"a value of {value} characters at most" in flat(ADR)
    assert f"cover {covers} points of it" in flat(ADR)
    assert f"is {width} rem wide" in flat(ADR)


def test_the_readme_says_what_opening_a_step_shows_and_links_the_decision() -> None:
    readme = flat(README)

    assert f"]({LINK})" in readme
    assert "Open draws that workflow inside the step, read-only" in readme
    assert "three workflows deep" in readme
