---
name: perseus-toolforge
description: Build, deploy, roll back, migrate, restart, verify or troubleshoot the Perseus Wikipedia gadget backend on Wikimedia Toolforge. Use for its API, worker and MariaDB operations.
---

# Perseus on Toolforge

Perform authorized operations directly over SSH. Follow the repository Git rules. Get explicit approval before changing secrets, deleting data, running destructive migrations or changing infrastructure. Never read, print or transmit secret values or private key contents. Use Toolforge Envvars through the running application. Keep raw logs, environment dumps and credentials out of output.

## Inspect

Use the Wikimedia identity from PowerShell. Keep host verification enabled.

```powershell
ssh -o IdentitiesOnly=yes -i "$env:USERPROFILE\.ssh\id_ed25519_wikimedia" nedamani@login.toolforge.org
```

Run `become perseus` on the login host. For a single SSH command use `become perseus toolforge jobs list`. For scripts stream Bash to `become perseus bash -s` over stdin. The login shell lacks Node. Use `toolforge webservice node22 shell /bin/sh /data/project/perseus/<script>` for noninteractive Node operations. Check the script's success marker because the CLI may fall back to streaming logs.

```sh
cd /data/project/perseus/www/js
toolforge jobs list
toolforge jobs show perseus-api | grep -E 'Image:|Status:'
toolforge jobs show perseus-worker | grep -E 'Image:|Status:'
curl -fsS --max-time 10 https://perseus.toolforge.org/v1/health
```

Expect both jobs Running on node22 and HTTP 200 with ok true and the backend package version. The API is a webservice running dist/api.js. The continuous worker runs dist/worker.js. Check fresh worker startup and job events separately. Filter JSON logs to known fields such as event, status, code, durationMs and version. Worker logs are in `/data/project/perseus/perseus-worker.out` and `.err`. Use `toolforge jobs logs perseus-api` for the API. Avoid raw request data and provider errors.

## Release

From the repository root use `pnpm deploy:toolforge --check` for a local build, typecheck, tests and audits. Use `pnpm deploy:toolforge` for a release. The script stages a clean runtime over SSH, installs from the generated npm lock, runs migrations, swaps directories, restarts both jobs and checks health. Review SQL changes before using `--reviewed-migrations`. Applied filenames are tracked in schema_migrations. Confirm backward compatibility because code rollback leaves the database schema in place.

The script keeps the prior directory and dependencies under `/data/project/perseus/www/.perseus-releases` and restores them on failed activation. Use `pnpm deploy:toolforge --rollback` to switch to the saved release. If SSH disconnects, check the active directory, release pointer, lock and both jobs before retrying. Preserve backups unless deletion is approved.

For a restart alone use `toolforge jobs restart perseus-api` for the API and `toolforge jobs restart perseus-worker` for the worker. Verify both jobs and API health afterward. For an authorized low-cost worker check use a synthetic partial finalization with prefilled units and no model calls. Check the terminal state and model call count. Keep test data isolated from real accounts and let normal retention handle job expiry.
