# 10. CI/CD and branches

## Branching model

```
 feature/xyz ──PR──►  dev  ──promote PR──►  qas  ──promote PR──►  prod
                       │                     │                     │
                       ▼                     ▼                     ▼
                 dev environment       qas environment      production (approval)
```

| Branch | Who merges | Meaning |
| --- | --- | --- |
| `feature/*`, `fix/*` | you | Short-lived work branches, created from `dev` |
| `dev` | after CI is green | Integrated, working code, deployed to the **dev** environment for developers |
| `qas` | promotion PR from dev | A release candidate under **quality assurance** testing (testers, demo users) |
| `prod` | promotion PR from qas, after QA sign-off | What real users run, deployed to **production** after a manual approval |

**Why three long-lived branches?** This matches the DEV → QAS → PRD landscape you already use in SAP work. Every change is tested in an environment that looks like production before real users see it, and `git log qas..dev` always shows exactly what the next release contains.

### Day-to-day

```bash
git checkout dev && git pull
git checkout -b feature/whatsapp-reminders
# ... work, commit ...
git push -u origin feature/whatsapp-reminders
# open a PR into dev on GitHub → CI runs → merge when green
```

### Releasing

GitHub → **Actions → Promote → Run workflow** → choose `dev -> qas` (later `qas -> prod`). It opens a pull request listing every commit being promoted. Merging it runs CI on the target branch, which then deploys that environment. You can also open the PR by hand.

**Hotfix:** branch from `prod`, PR into `prod`, then merge `prod` back into `qas` and `dev` so nothing is lost.

## The pipelines (`.github/workflows/`)

### `ci.yml`: runs on every push and PR to dev, qas, prod

| Job | Steps | Why |
| --- | --- | --- |
| **backend** | `npm ci` → ESLint → **unit tests** → **integration tests** against a real MongoDB service container | Catches logic and API regressions with a real database, in about 2 minutes |
| **frontend** | `npm ci` → ESLint → `next build` | A broken import or hooks mistake fails here, not in front of a user |
| **images** (after both pass) | Build all 14 images with `docker compose build` → start the **whole stack** → wait for `/api/health` → **Playwright end-to-end tests** in a real browser → on push only: push images to **GHCR** as `:<branch>` and `:<branch>-<sha>` | Proves the exact images that will be deployed actually start and work together. The SHA tag makes every deployment traceable and easy to roll back. |

Docs-only changes are skipped, and a newer push cancels the older run of the same branch, which saves minutes.

### `cd.yml`: runs after CI succeeds on a push to dev, qas or prod

| Branch | GitHub environment | Gate |
| --- | --- | --- |
| dev | `dev` | none |
| qas | `qas` | none (optionally add reviewers) |
| prod | `production` | **Required reviewers**: a person clicks Approve |

If the environment has the secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (and optionally `DEPLOY_PATH`), the job copies the compose files to the server over SSH and runs:

```bash
IMAGE_TAG=<branch>-<sha> docker compose -f docker-compose.yml -f docker-compose.prod.yml pull
IMAGE_TAG=<branch>-<sha> docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

then waits for `/api/health`. **Without those secrets the job finishes green** and writes "images ready, no server configured" in the run summary. Hosting hasn't been chosen yet, so the pipeline is complete and useful today and deploys as soon as a server exists.

You can also redeploy any environment by hand: **Actions → CD → Run workflow**.

**Rollback:** run CD again with an older commit, or on the server set `IMAGE_TAG=prod-<older sha>` and run `up -d`.

### `promote.yml`: one-click promotion PRs (described above)

### `dependabot.yml`: weekly dependency update PRs into `dev`

## One-time GitHub setup

1. **Push the branches** (the zip already contains them):
   ```bash
   cd medihome
   git remote add origin https://github.com/christyshaji500/medihome.git
   git push -u origin dev qas prod
   ```
2. **Default branch:** Settings → General → Default branch → `dev`.
3. **Workflow permissions:** Settings → Actions → General → Workflow permissions → "Read and write permissions" and tick "Allow GitHub Actions to create and approve pull requests" (needed by `promote.yml`).
4. **Environments:** Settings → Environments → create `dev`, `qas`, `production`. On `production` add yourself under **Required reviewers**.
   - Note: on a **private** repository with the free plan, required reviewers aren't available. Either make the repository public (also gives unlimited Actions minutes) or rely on the promotion PR as the approval step.
5. **Branch protection** (Settings → Branches → Add rule) for `qas` and `prod`: require a pull request and require the CI checks to pass.
6. Later, when you have a server: add the `DEPLOY_*` secrets to each environment and create `.env` on the server from `deploy/env/<env>.env.example`.

## Cost

| Item | Cost |
| --- | --- |
| GitHub Actions | **Free and unlimited for public repositories.** Private repositories get 2,000 free minutes/month. One full CI run is about 12–18 minutes, so roughly 100+ pushes a month fit. Pushing more often to a private repo would need a paid plan, so making the repo public is the free option (it suits a portfolio project anyway). |
| GitHub Container Registry | Free for public images. Private images share the free 500 MB package storage, which is enough for a few tags. Old tags can be deleted from the Packages page. |
| Dependabot, environments, branch protection | Free |

## Where to host later (free or cheap options)

The stack is ordinary Docker Compose, so anything that runs Docker works:

- **Oracle Cloud Always Free** (ARM VM, 4 cores / 24 GB RAM). Runs the whole stack on one machine for ₹0. Point the CD secrets at it.
- **A small VPS** (Hetzner, DigitalOcean, Lightsail) with Docker.
- **MongoDB Atlas M0** (free) for the database (`MONGO_BASE_URL`), **Cloudflare R2** (free 10 GB) instead of MinIO, and **Resend** (3,000 emails/month free) for email.
- **Cloudflare Tunnel** (free) gives HTTPS without opening ports, which is required for the caregiver camera and GPS.
