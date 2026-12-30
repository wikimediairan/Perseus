# Perseus Wikipedia User Script

Perseus runs as a Wikipedia user script or ResourceLoader gadget. It uses
the Toolforge API and returns wikitext through **copy** or **`article.wiki`
download**. It has no preview, editor, draft save, or publishing action.

## Development

Edit `apps/gadget/src/`. The two tracked files [gadget.js](gadget.js) and
[gadget.css](gadget.css) are the deployment artifacts. Rebuild them together
after a source change and include both in the review. From the repository
root, use Node 22.12+ and the workspace version of pnpm.

```sh
pnpm install --frozen-lockfile
pnpm build:gadget
pnpm test:gadget
pnpm --filter perseus-gadget check
pnpm lint:check
```

For ongoing edits, run `pnpm --filter perseus-gadget dev`. It watches the
module graph and rebuilds the two files. Reload the page using your local
copies after a rebuild. The unminified bundle includes source path comments
so you can find the corresponding module from a browser stack trace.

The [build script](build.mjs) uses esbuild to turn ES modules into one
classic script in a private scope. The entry point imports the stylesheet,
so esbuild also emits a single CSS file in cascade order. Both files work
without a runtime package loader, source maps, or a development server.
The `check` command rebuilds in memory and fails if a tracked artifact is
stale. CI runs this check before the workspace tests and builds.

## Module layout

| Area | Responsibility |
| --- | --- |
| [index.js](src/index.js) | Check the wiki, wait for MediaWiki and mount once. |
| [controller.js](src/controller.js) | Own one panel's state, coordinate refresh and render, and handle open and close. |
| [api.js](src/api.js), [auth.js](src/auth.js) | Validate the API origin, send requests, manage OAuth and clear sessions. |
| [wiki.js](src/wiki.js), [source.js](src/source.js), [selection.js](src/selection.js) | Identify articles, inspect revisions and manage the section tree. |
| [estimates.js](src/estimates.js), [jobs.js](src/jobs.js), [output.js](src/output.js) | Quote the current selection, run and recover jobs, and deliver output. |
| [preferences.js](src/preferences.js), [i18n/](src/i18n/) | Synchronize language choices, format messages and maintain one catalog per language. |
| [ui/](src/ui/), [styles/](src/styles/) | Build DOM elements and style each part of the panel. |

Feature functions receive the controller as `app`. Pass a small fake with
the fields and methods used by the function when testing a workflow.
Keep new network requests behind `app.api.request` and handle stale responses
before updating the view. Keep the selection key and estimate request bound
to the same revision, target and sections.

For a new label, add the same key and numbered placeholders to `en.js`,
`fa.js` and `tg.js` in `src/i18n/`. Resolve the label at render time with
`app.text(key, ...values)` so an open panel can change language. Add new
styles under `#perseus-gadget-root` and import them in [index.css](src/index.css).

## Interface language

Use the selector in the panel header before or after signing in. The interface
defaults to Persian (RTL). English and Tajik (Cyrillic) use LTR. Changing the
interface preserves the translation target, selected sections and current job.

The gadget remembers the choice in browser storage for this Wikipedia origin.
After sign-in, the saved Perseus account preference takes precedence unless
you just chose a language in the open panel. If the account has no preference
yet, the gadget saves the local choice. Failed writes can be retried from
the panel and are retried on the next account refresh after a reload.
The account preference is independent of the tab's login session.

Deploy the backend with migration `003_interface_language.sql` before updating
the script. Authenticated requests read `user.language` from `GET /v1/me` and
save `{"language":"tg"}` (or `en`, `fa`) through `POST /v1/me/language`.

## Configure and install as a global User Script

First publish **exact copies** of `gadget.js` and `gadget.css` as JavaScript
and CSS user subpages on Meta-Wiki, for example:

- `User:YOUR_USERNAME/Perseus.js`
- `User:YOUR_USERNAME/Perseus.css`

Then put this in your Meta-Wiki `User:YOUR_USERNAME/global.js`, replacing the
username and verified backend origin:

```js
window.PerseusGadgetConfig = {
  apiBaseUrl: "https://YOUR_TOOL.toolforge.org"
};
mw.loader.load(
  "https://meta.wikimedia.org/w/index.php?title=User:YOUR_USERNAME/Perseus.css&action=raw&ctype=text/css",
  "text/css"
);
mw.loader.load(
  "https://meta.wikimedia.org/w/index.php?title=User:YOUR_USERNAME/Perseus.js&action=raw&ctype=text/javascript",
  "text/javascript"
);
```

The code defaults to `https://perseus.toolforge.org`, which is an **example
from the backend README**, not a verified deployment address. Set
`apiBaseUrl` to the actual HTTPS origin in both the User Script config and
the backend's `PUBLIC_BASE_URL` / OAuth callback registration. The backend
must allow source Wikipedia origins through CORS, and Wikimedia's CSP must
allow the Toolforge connection; check the browser console during staging.

The launcher appears on supported Wikipedia source editions, including
mobile subdomains, and stays absent on Persian and Tajik Wikipedia. It appears
on non-article pages as well so the user's active job can be managed there.
Only a regular main-namespace article can start a new translation.

## Future official Gadget

After community review, publish the same JS and CSS as pages in the target
wiki's MediaWiki namespace and register an opt-in ResourceLoader gadget. An
illustrative `MediaWiki:Gadgets-definition` entry is:

```text
* Perseus[ResourceLoader|type=general|dependencies=mediawiki.util]|Perseus.js|Perseus.css
```

The exact page names, permissions and approval process belong to each wiki's
interface administrators and community. A Meta global User Script is the
first distribution stage; this repository does not publish it automatically.

## Behavior and trust boundary

1. The user opens Perseus and signs in through the backend's Wikimedia OAuth
   popup. The popup message is accepted only from the configured backend
   origin and the popup window. A displayed one-time code is a fallback when
   browser popup isolation blocks `postMessage`.
2. The bearer token stays in `sessionStorage` for this tab. Reload preserves
   it; a separate tab may require its own sign-in. No token is written to a
   wiki page, URL, localStorage, or the article.
3. The API inspects the current article and gives a heading tree. The user
   explicitly selects Persian (`fa`) or Tajik (`tg`). Lead and all sections
   begin selected. A parent branch toggle affects descendants; “متن این بخش”
   controls the parent's own prose independently.
4. A job is created with the inspected source revision pinned. The client
   polls the durable job and events every 2.5 seconds while the panel is open.
   Closing the panel or tab does not cancel the server job. On return, it
   restores the active job or the current article's recent result.
5. Only a completed job with `outputAvailable` can fetch the authenticated
   `article.wiki` endpoint. The client keeps its Blob and decoded wikitext in
   memory while the tab is open. Copy uses the Clipboard API; download saves
   the same Blob. Prefetching lets the copy action run directly in the user's
   click gesture, which matters for browser clipboard permissions. The
   wikitext is never inserted into the page DOM or persistent storage.

Before replacing a restorable result for the same article and target language,
the client asks for explicit confirmation. A backend `RESULT_EXISTS` response
caused by a race is shown as an error; the user can retry after refreshing the
job state.

## Estimate before starting

After a target language or selection change, the gadget waits 650 ms and sends
the pinned revision and section choices to `POST /v1/estimate`. A new
selection cancels the previous preview. Start stays disabled until the
current estimate arrives. The panel shows approximate input and output
tokens, service cost in USD at the configured maximum rates, credit needed
for sequential reservations and the expected remaining balance. No money
or tokens are reserved during this step.

If projected spending plus a later reservation might exceed the available
budget, the user must confirm the risk of a partial result. When a single
reservation exceeds available credit, the user can reduce the selection
or refresh the estimate after the balance changes. The server checks again
before creating the job. Deploy the updated API before publishing the gadget.

## Token balance

The panel reads the signed-in account's available, reserved and spent tokens
from `/v1/me` and job polling. It displays the daily UTC reset in local time.
The server checks each reservation again. A small positive balance may still
be insufficient for the next chunk. Automatic repairs are service-funded.
A manual retry can consume credit for new translations. When credit runs
out, the owner can still retrieve an existing result or finalize a partial
translation without another model call.

## Partial translation recovery

If a translation fails after some text has been saved, the owner can retry
unresolved text or choose to finish with original-language text. Finishing
requires confirmation and ends the job. The worker uses no new LLM requests
for this action. The panel labels partial results and shows the remaining
unit count. Closing the panel leaves the choice open until expiry.

## Testing and release

The [tests](tests/) use Node's test runner. Unit tests import the source
modules directly. [Bundle tests](tests/bundle.test.js) run the generated
script against a simulated MediaWiki page using LinkeDOM. The browser
client relies on browser APIs and `mw.loader.using("mediawiki.util")`.
It renders backend content as text and never executes it.

Before publication, check the two generated files in a real Wikipedia
session with a staging backend. Exercise OAuth popup and manual sign-in,
CORS/CSP, keyboard navigation, all three languages, clipboard permissions,
download, reload and multiple tabs on Vector, Vector 2022, Monobook and Minerva.

The backend still has documented correctness and concurrency gaps in
[`09-toolforge-backend-audit.md`](../../docs/architecture-research/09-toolforge-backend-audit.md).
Passing the client tests does not close those gaps.
