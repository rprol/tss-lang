# Publishing

How to put TSS on GitHub, GitHub Pages and npm, and how to release new versions.

## 1. Replace the placeholders

The repository uses `YOUR-GITHUB-USER` and `YOUR NAME` in URLs, package metadata and the licenses. Replace them once (macOS `sed`; on Linux drop the `''` after `-i`):

```sh
grep -rl --exclude-dir={node_modules,.git,out} -e 'YOUR-GITHUB-USER' -e 'YOUR NAME' . \
  | xargs sed -i '' -e 's/YOUR-GITHUB-USER/your-user/g' -e 's/YOUR NAME/Your Name/g'
```

Check the result with `git diff`, run `npm test`, and commit.

## 2. Create the GitHub repository and push

Create an **empty** repository named `tss-lang` on GitHub (no README, license or .gitignore), then:

```sh
git remote add origin https://github.com/your-user/tss-lang.git
git branch -M main
git push -u origin main
```

The `Tests` workflow runs on every push and pull request.

## 3. Enable GitHub Pages

In the repository: **Settings › Pages › Build and deployment**: source **Deploy from a branch**, branch `main`, folder `/docs`. The site appears at `https://your-user.github.io/tss-lang/` after a minute or two, with the live demo at `/tss-lang/demo/`. The `Documentation site` job in the `Tests` workflow builds it the same way on every push, so a page that would break the site fails there first.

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
