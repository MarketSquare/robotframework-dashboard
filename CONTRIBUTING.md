# 🛠️ Contributing

This document contains some usefull tips for contributing.

## ⚙️ Validate changes without installing the package
Sometimes it can be quite time consuming to constantly install (pip install .) the entire package to your python version.
To still run the code you can use the following command to run from the package itself. You can add all cli options you desire.
```sh
python -m robotframework_dashboard.main -n robot_dashboard.html
```
It is a good practice to make sure that after everything works like you expect to still install the package and run the same command from the installed version.
All commands should be executed from the root of the project, and can contain the same cli options as above.
```sh
pip install .
robotdashboard -n robot_dashboard.html
```

## ✅ Tests
There are three levels of tests in this project:

### Python Unit Tests
Python unit tests are located in `tests/python/` and run with pytest.
```sh
bash scripts/python-tests.sh
```

### JavaScript Unit Tests
JavaScript unit tests are located in `tests/javascript/` and run with [Vitest](https://vitest.dev/).
```sh
npm install
npm run test:js
```
Or on Windows:
```
scripts\javascript-tests.bat
```
To run in watch mode during development:
```sh
npm run test:js:watch
```

### Robot Framework End-to-End Tests
End-to-end tests are located in `tests/robot/` and cover:
- CLI
- Database
- Dashboard

All tests run automatically in GitHub Actions. They are triggered through the `.github/workflows/tests.yml` yml script. In this script details regarding the test pipeline can be found. The tests will run when:

- Creating a PR
- Pushing a commit to a PR
- Manually rerunning a workflow run in GitHub actions

Results can be found at the `PR > checks > Upload robot logs`.
The check will have a failed status if any tests has failed.

### Test Data
The `output.xml` / `log.html` files in `tests/robot/resources/outputs/` (also used by the python unit tests and the
example dashboard) are **generated** by `tests/robot/resources/generator/generate.py` from two simulated projects
(`WebshopUI`, `WebshopAPI`) with fake browser/API libraries. Do not edit the fixtures by hand; change the generator
(`libraries/profiles.py` decides which tests fail, are flaky, skip, throw exceptions or get slower; `RERUNS` in
`generate.py` decides which runs get their failed tests re-executed and merged with `rebot --merge`) and run

```
python tests/robot/resources/generator/generate.py
```

then refresh the reference screenshots and the text snapshots in `tests/robot/resources/__snapshots__/` by running the robot tests in Docker (the snapshots with `--variable REFERENCE_RUN:True`).
The generator suites are not part of the test pipeline. See `tests/robot/resources/generator/README.md`.

The example dashboard in `example/` is built from the same fixtures with `python scripts/example.py` (or `scripts\example.bat` on Windows). Add `--test` to build `robot_dashboard.html` in the repo root without updating `example/`, handy for eyeballing a change.

## Running Tests Locally - in a Docker Container
Run the tests locally on your PC before pushing and waiting for the results from the GitHub actions is always a good idea. But this requires to install the required components in your native PC. In some cases this will not work as expected bacause of the differemt versions used. E.g.  screenshots taken during the tests may differ, so that the tests might fail.

Using a Docker container to run the tests in avoids both, messing up your local system with installing the required parts for the tests and getting failed tests due to your setup. You just need to create the respective docker *images* by running the scripts as described below.

> Note: To use this method there is no need to understand how Docker is working in detail.

### Python Unit Tests - in Docker Container
To run the python based tests in a docker container, execute:
```bash
# Linux
bash scripts/docker/run-in-python-container.sh bash scripts/python-tests.sh
# Windows
C:> scripts\docker\run-in-python-container.bat bash scripts/python-tests.sh
```

### JavaScript Unit Tests - in Docker Container
To run the javascript based tests in a docker container, execute:
```bash
# Linux
bash scripts/docker/run-in-js-container.sh bash scripts/javascript-tests.sh
# Windows
C:> scripts\docker\run-in-js-container.bat bash scripts/javascript-tests.sh
```

### Robot Framework End-to-End Tests - in Docker Container
To run all the robot framework end-to-end tests in the Docker container in the same way as in the GitHub action:
```bash
# Linux
bash scripts/docker/run-in-robot-container.sh bash scripts/robot-tests.sh
# Windows
C:> scripts\docker\run-in-robot-container.bat bash scripts/robot-tests.sh
```

Failed tests are rerun once and the two attempts merged (`rebot --merge`) so that a transient browser crash or timing
race does not fail the pipeline; a test that is still red in `results/log.html` failed twice.

The GitHub action runs the same image, prebuilt and published to GHCR by `.github/workflows/test-image.yml`
(rebuilt when `requirements-test.txt` or `scripts/docker/test-dashboard-robot.dockerfile` change on `main`).

Browser tests never sleep before a screenshot: `Wait For Dashboard Idle` polls `window.dashboard_is_idle()`, a hook
the tests inject into the page (`tests/robot/resources/scripts/dashboard_idle.js`) that is only true when no spinner, overlay, modal, fade or chart animation is in progress.

To run a individual tests out of a suite:
```bash
# Linux
bash scripts/docker/run-in-robot-container.sh robot -t "*version*" tests/robot/testsuites/00_cli.robot
# Windows
C:> scripts\docker\run-in-robot-container.bat robot -t "*version*" tests/robot/testsuites/00_cli.robot
```
To run a single test suite in such a container:
```bash
# Linux
bash scripts/docker/run-in-robot-container.sh robot tests/robot/testsuites/02_overview.robot
# Windows
C:> scripts\docker\run-in-robot-container.bat robot tests/robot/testsuites/02_overview.robot
```

> Note: It is not required to run any `pip install .` as this will be done by the script within the Docker container.

#### How does it Work
Using the scripts require that you are in the top-level directory of your working copy of the git repository. When using the script, the following happens:
- It is launching a new Docker container based on the image created (see below)
- The current working directory is getting mounted to `/robotframework-dashboard` within the container
- Depending on the script / image you use:
    - The python based container contains all the setup required to run the python utit tests.
    - The javascript based container contains all the setup of node.js and npm. The dependenies are getting installed automatically by `npm ci`.
    - The robot based container contains the setup to run robot framework tests. Your current version of the dashboard from the working directory is installed by `pip install .`
- The arguments you provide are executed as a bash command within the container
    - Due to the mounted working directory all the generated results can be accessed directly 
- Once the command is completed, the running container is stopped and thrown away

#### Prerequisuites and Setup
Running the tests in a Docker container requires a working docker installation. To check if your system has Docker installed check for the version:
```bash
# Linux
$ docker -v
Docker version 29.3.0, build 5927d80
# Windows
C:> docker -v
Docker version 29.3.1, build c2be9cc
```
If you have no Docker installer yet, follow the instructions to [Install Docker Engine](https://docs.docker.com/engine/install/) depending on your Linux OS. One way is to use the *convenient script*:
```bash
$ curl -fsSL https://get.docker.com -o get-docker.sh
$ sudo sh get-docker.sh
```
If you are running on Windows, follow the instructions in [Install Docker Desktop on Windows](https://docs.docker.com/desktop/setup/install/windows-install/)

Once Docker is available verify if you are allowed to run docker commands.
```bash
# Linux
$ docker ps
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
```
If you see such an error message then your user is not configured to use docker. In most Linux environments this can be done by adding your user to the `docker` group (see [Linux post-installation steps](https://docs.docker.com/engine/install/linux-postinstall/#manage-docker-as-a-non-root-user)):
```bash
$ sudo usermod -aG docker $USER
```
Don't forget to relogin to make the new group membership effective for your user.

#### Creating the Docker Images
Once Docker is working you need to generate an *image* for each type of tests (python, javascript, robot framework). 
> Note: If you are not familar with docker, imagine an *image* as an ISO image of a Linux live-CD. It is an immutable preconfigured setup of an OS which can be used to run it without installing.

The respective image can be easily created by one of the following:
```bash
# Linux
$ bash scripts/docker/create-test-image.sh python
$ bash scripts/docker/create-test-image.sh js
$ bash scripts/docker/create-test-image.sh robot
# Windows
C:> scripts\docker\create-test-image.bat python
C:> scripts\docker\create-test-image.bat js
C:> scripts\docker\create-test-image.bat robot
```

The image is created in the following steps:
##### Image for Python Tests
For the python based one:
- It is based on the public image `ubuntu:latest`, as of writing 24.04 LTS.
- Installs the latest `python3` and `pip` from the distribution
- Installs all the project requirements to perform the tests from `requirements-dev.txt`
- Creates and go into the working directory `/robotframework-dashboard`

##### Image for Javascript Tests
For the javascript based one:
- It is based on the public image `ubuntu:latest`, as of writing 24.04 LTS.
- Installs `curl` and the latest `node.js v24` from the distribution
- Creates and go into the working directory `/robotframework-dashboard`

##### Image for Robot Framework Tests
For the robot framework based one:
- It is based on the public image `mcr.microsoft.com/playwright:v1.56.0-jammy`, a *framework for Web Testing and Automation*.
    - which is based on `ubuntu:jammy` (ubuntu 22.04)
- Installs the latest `python3-pip` from the distribution
- Installs all the project requirements to perform the tests from `requirements-test.txt`
- Initializes the `robotframework-browser` library
- Creates a working directory `/robotframework-dashboard`

The image created is being used whenever a new docker container is launched by the `scripts/docker/run-in-test-container.sh`. The image is static. To address changes in the `requirements-test.txt` you can recreate (and replace) the image by running the `create-test-image.sh` or `create-test-image.bat` once again. You can also force a complete requild of the image by:
```bash
# Linux
$ bash scripts/docker/create-test-image.sh python --no-cache
# Windows
C:> scripts\docker\create-test-image.bat python --no-cache
```

## 🌐 Translations

The dashboard and the admin page translate their texts through `robotframework_dashboard/js/i18n/`:

- `en.js` holds every text, keyed like `menu.overview` or `settings.language`. It is the source: a key another language does not have shows the English text.
- `fr.js`, `de.js`, `nl.js` hold the same keys in that language, plus the date-fns locale and the time axis formats (date-fns tokens per Chart.js time unit).
- `i18n.js` has the `LANGUAGES` registry and the helpers: `t("key", { param })` for texts built in JavaScript, `t_count("key", count)` for texts with an amount (`key.one` / `key.other`), `translate_element()` for the templates and for html built in JavaScript, `translate_columns()` for DataTables column titles.

**Adding a text**
- Template: keep the English text and add `data-i18n="key"` (or `data-i18n-title`, `data-i18n-placeholder`, `data-i18n-aria-label` for attributes). The English page stays exactly the same; other languages are translated once at startup.
- JavaScript: use `t("key")` instead of the English string. Call it when the text is shown, not in a module-level constant: modules are evaluated before the language is set. Lists of options keep a `labelKey` and translate it when they are rendered.
- Never translate values that are stored or compared (graph labels in settings and layouts, option values such as `All`, `PASS`/`FAIL`/`SKIP`).
- Add the key to `en.js` and to every other language. `{name}` parameters must stay the same in every language. If you cannot translate a text, say so in the pull request and ask for help.

**Adding a language**
1. Copy `en.js` to `<code>.js`, translate the texts, set `name` (in the language itself), `dateFnsLocale` and `dateFormats`.
2. Register it in `LANGUAGES` in `js/i18n/i18n.js` and in `LANGUAGES` in `robotframework_dashboard/languages.py`.
3. Add the date-fns locale to `DEPENDENCIES` in `dependencies.py` with an offline copy in `dependencies/`, the URL table in `docs/advanced-cli-examples.md` and `licenses/THIRD_PARTY_LICENSES.txt`.
4. Ask a native speaker to review the texts in the pull request.

`tests/javascript/i18n.test.js` fails on keys a language lacks or has that English does not, on changed `{parameters}`, on keys used in the templates or code that `en.js` lacks, and on template texts that differ from `en.js`. `tests/python/test_languages.py` checks that the Python and JavaScript language lists match.

## 📖 Docs

The docs site is versioned. `.github/workflows/deploy.yml` builds and deploys it on every push to `main`, on every `vX.Y.Z` tag push and on manual dispatch:

| URL | Built from |
|---|---|
| `/robotframework-dashboard/` | the latest release tag |
| `/robotframework-dashboard/dev/` | `main` (unreleased changes, `noindex`) |
| `/robotframework-dashboard/vX.Y.Z/` | every release tag from `v1.3.0` on (`noindex`) |
| `/robotframework-dashboard/vX.Y.Z/` | every PyPI release before `v1.3.0` (0.1.1 – 1.2.2): the README of that release as a single page (`noindex`) |
| `/robotframework-dashboard/versions.json` | list of all versions, feeds the version switcher in the nav bar |

So a docs change merged to `main` shows up under `/dev/` right away and reaches `/` with the next release tag. The version switcher and the "old version" banner read `versions.json` at runtime, so a new release appears in every version without rebuilding them; CI keeps the finished builds of released versions in an `actions/cache` (`.docs-dist-cache/`) and only rebuilds `/dev/` on a normal push, or everything once when `docs/.vitepress/`, the build scripts or `package-lock.json` change. Old tags are immutable: their markdown is built as-is, only the current `docs/.vitepress/` (config, theme, banner) and `scripts/docs/copy-static.mjs` are copied over each checkout by `scripts/docs/build-versioned-docs.mjs`. If an old tag breaks the build (e.g. a dead link), add a text replacement for that tag to the `PATCHES` table in that script. The releases before `v1.3.0` were never tagged; `scripts/docs/legacy-docs-versions.json` maps each of them to the commit that introduced its version string, and the build turns that commit's `README.md` into the page (images copied along, repo-relative links pointed at GitHub at that commit). This list is closed — nothing needs to be added to it for new releases. The demo videos under `docs/public/` are only shipped with the root build; every other version references them from there to stay well below the 1 GB GitHub Pages limit. Each version's example dashboard gets a small shim (`DOCS_STORAGE_NAMESPACE` in `scripts/docs/copy-static.mjs`) that prefixes its localStorage keys, so the settings saved by one version cannot break the dashboard of another.

To locally test the documentation you can do the following:
1. Install node.js
2. Run below to install the vitepress plugin and all other dependencies
```
npm install
```
3. Run below to start the dev server on which you can see the docs. This will provide live updates.
```
npm run docs:dev
```
4. To build the versioned site the way CI does (all tags, ~1 min) or only a few versions, and preview it under the same `/robotframework-dashboard/` prefix as GitHub Pages:
```
npm run docs:build:versions
npm run docs:build:versions -- --only latest,dev,v1.3.0
npm run docs:build:versions -- --only latest,legacy       # latest + all README-only releases
npm run docs:build:versions -- --cache-dir .docs-dist-cache   # reuse finished builds between runs, like CI
npm run docs:build:versions -- --only dev --no-example         # skip rebuilding the example dashboard
npm run docs:preview:versions
```
The `dev` version rebuilds `example/robot_dashboard.html` from its own worktree first (`scripts/example.py`), so the example under `/dev/` shows what `main` does rather than what the last release did. Every released version keeps the example that was committed for it. The rebuild needs a python with the package dependencies installed; without one the build keeps the committed example and says so, and `--no-example` skips it on purpose. Neither writes into your checkout: the rebuild happens in the temporary worktree.
