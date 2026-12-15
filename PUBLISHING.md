# Publishing

How to put TSS on GitHub, GitHub Pages and npm, and how to release new versions.

## 1. Names and URLs

The package metadata, licenses and docs use the GitHub user `rprol` and the author name Rubén Prol. If the repository moves, replace `rprol` in the URLs (`grep -rn rprol --exclude-dir={node_modules,.git,out}`).

## 2. The GitHub repository

The code lives at `git@github.com:rprol/tss-lang.git` (private), default branch `main`. The `Tests` workflow runs on every push to `main` and on every pull request.

## 3. Enable GitHub Pages

In the repository: **Settings › Pages › Build and deployment**: source **Deploy from a branch**, branch `main`, folder `/docs`. The site appears at `https://rprol.github.io/tss-lang/` after a minute or two (a private repository needs a paid GitHub plan for Pages), with the live demo at `/tss-lang/demo/`. The `Documentation site` job in the `Tests` workflow builds it the same way on every push, so a page that would break the site fails there first.

To preview locally: `cd docs && bundle install && bundle exec jekyll serve`.

## 4. First npm release

You need an npm account (`npm adduser`). Check that the name is free with `npm view tss-lang` (a 404 means it is), then:

```sh
npm ci
npm test
npm pack --dry-run          # review the file list: out/**/*.js, out/**/*.d.ts, README, LICENSE, CHANGELOG
npm publish --access public
```

`prepublishOnly` runs the tests again before publishing.

## 5. Automate releases

Create an npm access token (**npmjs.com › Access Tokens › Generate New Token**, type *Automation* or a granular token with publish rights for `tss-lang`). In GitHub: **Settings › Secrets and variables › Actions › New repository secret**, name `NPM_TOKEN`.

From then on, a published GitHub release runs the `Publish` workflow: it tests, publishes to npm with provenance, and attaches `tss-language.vsix` to the release.

## 6. Release flow

```sh
# 1. Update CHANGELOG.md and commit it. Then bump the version:
npm version minor            # or patch / major
git push --follow-tags

# 2. Create the GitHub release from the tag (this triggers the Publish workflow):
gh release create "v$(node -p "require('./package.json').version")" --generate-notes
```

`npm version` updates `package.json`, runs the `version` script (which gives `editors/vscode/package.json` the same version), and commits and tags `vX.Y.Z` with both.

## Working locally with another project

```sh
npm run build
npm link                    # in this repository
npm link tss-lang           # in the other project
```

`npx tssc` and `import { compileString } from 'tss-lang'` then use your working copy. Run `npm run build` after each change (or keep `npx tsc -b -w` running). Undo with `npm unlink tss-lang` in the other project.
