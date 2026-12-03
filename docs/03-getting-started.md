# 3. Getting started

## Option A: Docker (recommended)

**You need:** Docker Desktop (Windows/Mac) or Docker Engine with Compose v2.24 or later (Linux). Nothing else, not even Node.

```bash
cd medihome
cp .env.example .env            # Windows PowerShell:  copy .env.example .env
docker compose up -d --build
```

The first run downloads base images and builds 14 images, which takes about 5–10 minutes. Later starts take seconds. When `docker compose ps` shows every container **running** or **healthy**, open http://localhost:3000.

### What happens when you run it

1. `--build` builds one image per microservice from `services/Dockerfile`. The npm dependencies of all services are installed in a shared first stage, so they are built once and reused.
2. MongoDB, Redis, RabbitMQ, MinIO and Mailpit start first. The app services wait for their health checks (`depends_on: condition: service_healthy`).
3. Each service connects to its own database and **seeds demo data** the first time: a hospital called "Medihome Main Hospital", doctors with OP timings, patients, today's appointments, medicines with batches, wards and beds, lab prices, caregivers and a home-care assignment.
4. The gateway starts on port 4000, and the frontend on 3000.

### Coming back after a few days

```bash
# 1. Start Docker Desktop and wait until it says "Engine running"
# 2. Then:
cd medihome
docker compose up -d
```

No `--build` is needed unless the code changed. Data is kept in Docker volumes.

### After changing code

```bash
docker compose up -d --build                 # rebuild what changed and restart it
docker compose up -d --build billing-service # or just one service
```

### Useful commands

| Command | What it does |
| --- | --- |
| `docker compose ps` | List containers and their health |
| `docker compose logs -f gateway auth-service` | Follow logs |
| `docker compose restart patient-service` | Restart one service |
| `docker compose stop` | Stop everything (data kept) |
| `docker compose down` | Remove containers (data kept in volumes) |
| `docker compose down -v` | Remove containers **and data** (demo data re-seeds next start) |

### Changing ports (for example, ShopVerse already uses 4000)

Every published port is a variable in `.env`:

```ini
FRONTEND_PORT=3000
GATEWAY_PORT=4100       # was 4000
MAILPIT_UI_PORT=8025
RABBITMQ_UI_PORT=15672
MINIO_CONSOLE_PORT=9001
GRAFANA_PORT=3001
```

Then run `docker compose up -d` again. Inside Docker the services always talk to each other on their internal ports, so only the host side changes.

To find what holds a port on Windows: `netstat -ano | findstr :4000`, then `tasklist /FI "PID eq <pid>"`. If it is another project's container, stop it with `docker ps` and `docker stop <name>`.

## Option B: run the code with npm (for development)

Use this when you want instant reloads while editing. Infrastructure still runs in Docker.

```bash
# 1. Databases and brokers, with their ports published on your machine
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d mongo redis rabbitmq minio mailpit

# 2. All 13 microservices with auto-reload (one terminal)
cd services
npm install
npm run dev

# 3. The frontend (second terminal)
cd frontend
npm install
npm run dev
```

Locally, services use `localhost` defaults for MongoDB, Redis, RabbitMQ, MinIO and SMTP, so no `.env` is needed for this mode. Don't run Option A and Option B at the same time, because they use the same ports. Run `docker compose stop gateway frontend` (or everything) first.

## Windows notes

- **"open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified"** means Docker Desktop is not running. Start it and wait for "Engine running".
- **`npm` errors with ENOENT package.json** means you are in the wrong folder. Run `npm` inside `services/` or `frontend/`, not the project root.
- If `localhost:3000` "can't be reached", check `docker compose ps`. A container stuck in "Created" usually means a port clash. Read `docker compose logs frontend`.

## Where is the database? How do I use real data?

By default MongoDB runs in the `mongo` container and stores data in the `mongo-data` Docker volume. The demo data is only seeded when a collection is empty. To start clean with no demo data:

```ini
# .env
SEED_DEMO=false
```

then run `docker compose down -v && docker compose up -d`. Only the admin and platform accounts are created, so you add departments, doctors and staff from the admin screens.

To use **MongoDB Atlas** (free M0 cluster) instead of the container, set `MONGO_BASE_URL=mongodb+srv://user:password@cluster0.xxxx.mongodb.net` in `.env`. Each service still gets its own database on that cluster.

To browse the data, connect **MongoDB Compass** (free) to `mongodb://localhost:27017` while running with `docker-compose.dev.yml`.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| Login says "Request failed (404)" | The gateway is not running or the frontend points at the wrong port. Check `docker compose ps` and `GATEWAY_PORT`. |
| A page shows "The … service is not reachable right now" | That microservice is down. Run `docker compose logs <service>`. Other pages keep working. |
| No emails | Open Mailpit at http://localhost:8025. All mail is caught there in development. |
| Camera or GPS don't work on the caregiver app from a phone | Browsers only allow camera and location on `https://` or `localhost`. For phone testing use a free tunnel (Cloudflare Tunnel or ngrok free) to get an https URL. |
| Face check says "Loading face check…" forever | The face models are copied to `frontend/public/models` by `npm run dev` / `npm run build`. Rebuild the frontend image. |
| `/api/health` shows a service as "down" | Wait 30–60 s after start, because services retry the database connection. If it persists, read that service's logs. |
