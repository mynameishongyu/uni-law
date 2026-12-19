# Contributing

Write pull request titles and descriptions in English.

Format pull request titles as `type: description` or `type(scope): description` following [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). Choose a type that fits the change, such as `feat`, `fix`, `docs`, `refactor`, `test`, `ci`, or `chore`. Start the description with an imperative verb.

- `feat(panel): add an option to skip previously read articles`
- `fix(tabs): keep a detail tab open when the user takes over`
- `docs: clarify how to install the extension`

Include both sections below in every pull request description.

## Summary

Explain why the change is needed and what it changes. Link to a related issue when relevant. If the extension needs new permissions or access to more sites, explain why.

## How did you test this change?

Describe the checks you ran and what you observed. Report Node.js test results and Chrome checks separately. For UI changes, include a screenshot or recording when it helps reviewers see the result. If you did not test the change, explain why.

---

See the [development guide (in Chinese)](docs/development.md) for issue reporting, local setup, testing, and packaging.
