# Prima for Visual Studio Code

Language support for [Prima](https://github.com/TickPoints/prima-language), a
symbol-first scientific computing language.

The extension covers the editor surface statically — syntax highlighting, a
`.pra` file icon, language configuration, and snippets — and, when the `prima`
toolchain is on your `PATH`, surfaces its `prima check` diagnostics and runs
`prima fmt` from the editor.

## Features

- **Static checking** — when a `prima` binary is available, the extension runs
  `prima --json check` on demand and on save (`prima.checkOnSave`), and maps the
  toolchain's diagnostics into VS Code problems. Codes (`error[E0010]`,
  `warning[W0003]`, …), notes, and `= help:` suggestions are shown; the status
  bar reflects the latest result per open file and re-checks every open `.pra`
  file when clicked. A run that cannot produce diagnostics (missing binary, a
  timeout, a crash) is reported as a failure, never as a pass.
- **Formatting** — `prima fmt` backs a document formatting provider and the
  **Prima: Format Current File** command; `prima.formatOnSave` formats before
  saving, while VS Code's own `editor.formatOnSave` works through the provider.
  A document that does not parse is never rewritten.
- **Syntax highlighting** — a full TextMate grammar (`source.prima`) covering:
  - keywords and reserved words (`let`, `fn`, `class`, `self`, `match`, `impl`,
    `parfor`, `config`, `import`, `async`/`trait`, ...);
  - the numeric tower and container types (`Integer`, `Rational`, `Number`,
    `Complex`, `F64`, `I8..U128`, `Array<T>`, `Dict`, `Set`, `Result<A, B>`,
    `Result<T, Error>`, `Fn(...) -> T`, ...);
  - string family: `"..."`, `'...'`, raw `r"..."`/`r'...'`, f-strings
    `f"..."`/`f'...'` (with `{expr}` interpolation), raw f-strings `rf"..."`,
    and TeX literals `tex"..."`;
  - number literals (decimal, `0x`/`0b`, floats);
  - operators including `^`, `@`/`@.`, `..`/`..=`, `:=`, `->`/`=>`, `∪`/`∩`
    (the removed `|>` is not highlighted);
  - annotations `@builtin`, `@jit`, `@gpu`, `@parallel`, `@c_api::extern`;
  - built-in symbols (`\e`, `\pi`, `\i`, `\infty`, `\sqrt`,
    `physics::\planck_const`, ...) and stdlib module namespaces before `::`
    (`linalg`, `math`, `iter`, `text`, ...);
  - enum variants (`Some`/`None`/`Ok`/`Err`/`Nil`) and comments (`///` docs,
    `//!` module docs, `//`, `/* */`);
  - Unicode identifiers (for example `fn α(x)`).
- **File icon** — a lightweight *Prima Icons* theme (File icon theme → *Prima
  Icons*) gives `.pra` files the Prima mark; everything else keeps the default
  icon set.
- **Language configuration** — `//` / `/* */` comments, bracket
  auto-closing/surrounding, indentation after `{`, `(` and `[`, and automatic
  continuation of `///` and `//!` comments.
- **Snippets** — `let`/`let mut`, `const`, `pub let`/`pub fn`, `fn`, `class`,
  `impl`, `for`, `while`, `if`/`if-else`/`if let`/`while let`, `match`,
  `import`, `config`/`with config`, `parfor`, comprehensions, `println`, and
  more.

## Requirements

- The [Prima toolchain](https://github.com/TickPoints/prima-language) is
  **optional** — syntax highlighting, icons, and snippets work without it. The
  *check* and *format* commands need a `prima` binary on your `PATH`; point the
  extension at a different location with the `prima.command` setting. The
  extension is developed and tested against Prima 0.7.x: `--json` diagnostics
  need 0.4 or newer, and `prima fmt` needs a build that ships the `fmt`
  subcommand.

## Install

- From the [VS Code Marketplace](https://marketplace.visualstudio.com/vscode)
  (once published): search **Prima**.
- From a `.vsix`: `code --install-extension prima-lang-<version>.vsix`.

## Usage

Open any `.pra` file (or set the language to **Prima**). The `.pra` extension is
registered automatically; to use the custom file icon, select *Prima Icons* in
the command palette (*Preferences: File Icon Theme*) or run **Prima: Enable .pra
File Icons**.

`.pra` files are checked automatically on save when a `prima` binary is found
(turn this off with `prima.checkOnSave`). A clean file on disk is checked in
place, so relative imports resolve from its own directory; a dirty or untitled
buffer is checked through a temporary copy, where relative imports cannot be
resolved until the file is saved.

The following commands are available from the command palette:

- **Prima: Check Current File** — run `prima check` on the active editor.
- **Prima: Check All Open Files** — check every open `.pra` document.
- **Prima: Format Current File** — run `prima fmt` and apply the result.
- **Prima: Enable .pra File Icons** — switch to the *Prima Icons* theme.
- **Prima: Show Version** — report the extension version.

Format on save is opt-in through `prima.formatOnSave`, or by enabling VS Code's
`editor.formatOnSave` for the language. The formatter is canonical rather than
configurable: `prima fmt` uses 4-space indentation and its own line layout.

Region folding uses the extension's own `//#region` / `//#endregion` markers;
the language itself has no such convention.

## Settings

- `prima.enable` — enable `prima check` diagnostics and the status bar item
  (default: `true`). Formatting and the check/format commands still work when
  this is off.
- `prima.checkOnSave` — check automatically when a `.pra` file is saved
  (default: `true`). Turn this off to silence known false positives while still
  allowing manual checks.
- `prima.formatOnSave` — format with `prima fmt` before saving (default:
  `false`). Ignored when VS Code's `editor.formatOnSave` already formats Prima
  files, so a save is never formatted twice.
- `prima.command` — the `prima` executable path or command name used for
  `prima check` and `prima fmt` (default: `prima`). This setting is
  machine-scoped: a workspace cannot change which binary runs.

## Known issues

`prima check` (0.7.x) no longer produces the old symbolic-name, guard-variable,
class-member, and refutable-`let` false positives. What remains is shown as-is
rather than filtered:

- `W0003 unused_binding` can fire on exported items when a module is checked in
  isolation (`pub let`, `@c_api::extern`); it is not reported when the importer
  is checked instead.
- A dirty buffer has no on-disk source, so checking it uses a temporary copy and
  a relative `import` will report `E0030` until the file is saved.
- The formatter is canonical: it does not read `editor.tabSize` or
  `editor.insertSpaces`, and it rewrites string literals in `prima fmt`'s own
  escaping style.

The extension does not suppress toolchain diagnostics: if a check or format run
cannot produce a result, it says so instead of reporting a pass.

## Development

The JavaScript toolchain is [Bun](https://bun.sh):

```bash
bun install
bun run compile            # tsc -> out/ (required before the other steps)
bun run test:unit          # pure mocha, no VS Code download (~1s)
bun run test:integration   # @vscode/test-electron (headless: xvfb-run -a bun run test:integration)
bun run test               # compile + unit + integration
bun run package            # vsce package -> prima-lang-*.vsix (run compile first)
```

CI (`.github/workflows/ci.yml`) compiles, runs the unit and integration suites,
and packages a `.vsix` on every push and PR; it also lists the packaged files to
catch `.vscodeignore` regressions.

## Publishing

Pushing a `v*` tag compiles, tests, and packages the extension, then attaches
the resulting `.vsix` to a matching GitHub Release — CI holds no credentials:

```bash
# bump the version in package.json and CHANGELOG.md first, then:
git tag v0.3.0
git push origin v0.3.0
```

The tag must equal the `version` in `package.json` — plain `major.minor.patch`,
because the Marketplace rejects semver pre-release suffixes — and the workflow
fails otherwise. The tag also selects the channel: an **even minor** version
(`v0.2.0`) is a stable release, an **odd minor** version (`v0.3.0`) is a
pre-release, and the GitHub Release is flagged accordingly. That is the
[recommended convention](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#prerelease-extensions),
which keeps a release ahead of the pre-release it supersedes. The `release`
workflow can also be started manually from the Actions tab, passing an existing
tag.

### Publishing to the Marketplace

Putting the extension on the
[VS Code Marketplace](https://marketplace.visualstudio.com/) is a deliberate,
manual step — CI holds no publish credentials. Build the `.vsix` and publish that
same artifact, so the Marketplace build matches the release:

```bash
bun run compile && bun run package
bunx vsce publish --no-dependencies --packagePath prima-lang-<version>.vsix
# odd minor (pre-release): add --pre-release
```

`vsce` can authenticate two ways:

- **Personal access token** — `bunx vsce login TickPoints` once; the token needs
  the *Marketplace → Manage* scope. Azure DevOps
  [retires global PATs on 2026-12-01](https://devblogs.microsoft.com/devops/retirement-of-global-personal-access-tokens-in-azure-devops/),
  so this is a stopgap.
- **Microsoft Entra ID** — after `az login` with an account that is a member of
  the `TickPoints` publisher, pass `--azure-credential`. Preferred once PATs are
  gone, and no app registration is needed for local use.

## Roadmap

- Language server protocol client + `prima`-backed server (hover from stdlib
  docs, completion, go-to-definition; `prima check` already covers diagnostics).

## License

[MIT](./LICENSE)
