# Medihome documentation

Read these in order if you are new to the project. Each page covers **what** was built, **how** it works, and **why** it was built that way.

1. [Overview](01-overview.md): the problem, the users, the scope
2. [Architecture](02-architecture.md): the big picture and the reasoning behind it
3. [Getting started](03-getting-started.md): run it with Docker or npm; Windows notes; troubleshooting
4. [Features by role](04-features-by-role.md): every workspace, screen by screen
5. [Services reference](05-services.md): each microservice in detail
6. [Tech stack and why](06-tech-stack.md): every tool and library, with the reason it was chosen
7. [Security](07-security.md): authentication, authorisation, tenancy, audit
8. [Events and realtime](08-events-realtime.md): RabbitMQ, background jobs, Socket.io
9. [Home-care module](09-caregiver-module.md): caregiver attendance with selfie, GPS and face match
10. [CI/CD and branches](10-cicd.md): dev → qas → prod with GitHub Actions
11. [Testing](11-testing.md): unit, integration, end-to-end
12. [Observability](12-observability.md): health, metrics, dashboards, tracing
13. [Configuration](13-configuration.md): environment variables
14. [Excluded items and future work](14-excluded-and-future.md): the ❌ list and upgrade paths

## Project history in one paragraph

**v1** implemented the original *Medihome API Specification v1.0* exactly: six roles (admin, doctor, reception, lab, pharmacy, patient), an API gateway, five microservices, JWT access tokens with rotating refresh tokens, and Docker. **v2** (this version) added the roadmap's phases 1–4: OP slots and video consultations, a unified billing service with online payments and insurance claims, inpatient wards, pharmacy batches/expiry/purchasing, signed PDFs, file uploads, realtime notifications, email, three languages, two-factor login, fine-grained permissions, multi-hospital tenancy, an audit log, AI-assisted features, ABHA, the home-care caregiver module, observability, automated tests and a three-environment CI/CD pipeline. Every original v1 endpoint still works unchanged.
