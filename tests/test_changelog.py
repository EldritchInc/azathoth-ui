"""Tests that the changelog's first entry is this release."""

import re
from pathlib import Path

from azathoth_ui import __version__

CHANGELOG = Path(__file__).parents[1] / "CHANGELOG.md"


def headings() -> list[str]:
    """Return the changelog's entries' headings, newest first."""

    return re.findall(r"^## (\S.*)$", CHANGELOG.read_text(encoding="utf-8"), re.MULTILINE)


def test_the_first_entry_is_this_release() -> None:
    assert headings()[0] == __version__
    assert "Unreleased" not in headings()


def test_the_patch_release_says_what_it_fixes_and_records_choosing_a_model() -> None:
    text = CHANGELOG.read_text(encoding="utf-8")
    entry = " ".join(text.split("\n## 1.6.1\n", 1)[1].split("\n## ", 1)[0].split())

    assert "No workflow at this address" in entry
    assert "Or always use one of them" in entry
    assert "Choose by needs instead" in entry
    assert (
        "https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/"
        "0018-choosing-a-steps-model.md"
    ) in entry


def test_the_finding_release_says_what_it_adds_and_records_it() -> None:
    text = CHANGELOG.read_text(encoding="utf-8")
    entry = " ".join(text.split("\n## 1.6.2\n", 1)[1].split("\n## ", 1)[0].split())

    for words in (
        "Only workflows nothing else calls",
        "Called by",
        "with the same steps",
        "Runs the workflow",
        "Fit View",
        "Compact",
        "uvx azathoth-ui",
    ):
        assert words in entry, words
    assert (
        "https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/"
        "0019-finding-the-way-among-many-workflows.md"
    ) in entry


def test_the_azathoth_1_7_release_says_what_it_adds_and_records_it() -> None:
    text = CHANGELOG.read_text(encoding="utf-8")
    entry = " ".join(text.split("\n## 1.7.0\n", 1)[1].split("\n## ", 1)[0].split())

    for words in (
        "GET {instance}/providers",
        "Acme Large, low effort",
        "Unchecking every effort removes `efforts`",
        "Turning it off removes `replay`",
        "Replays tab",
        "A Setup page in the rail",
        "as Azathoth's matching names them",
        "Azathoth's `runs.replay_summary`, reading every kept run once",
        "The editor needs Azathoth 1.7, `azathoth-ai[mcp]==1.7.*`",
    ):
        assert words in entry, words
    assert (
        "https://github.com/EldritchInc/azathoth-ui/blob/main/docs/adrs/"
        "0021-providers-efforts-and-replay-in-the-editor.md"
    ) in entry


def test_the_first_release_says_nothing_of_pre_releases() -> None:
    text = CHANGELOG.read_text(encoding="utf-8")

    for prerelease in ("1.4.0b", "1.5.0a", "1.5.0b", "1.6.0a", "1.6.0b", "1.7.0a", "1.7.0b"):
        assert prerelease not in text, prerelease
