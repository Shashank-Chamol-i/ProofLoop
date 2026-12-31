<div align="center">

# ProofLoop

**Investigate claims. Follow the evidence. Understand the verdict.**

ProofLoop is a full-stack claim investigation workspace that turns a question into a traceable verification run, with live progress, evidence sources, and a structured verdict.

[**Launch ProofLoop ↗**](https://proofloopfre.netlify.app/) · [Backend service ↗](https://proofloop-0dbf.onrender.com) · [API reference](#api-reference) · [Run locally](#getting-started)

![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript-61DAFB?logo=react&logoColor=black)
![Backend](https://img.shields.io/badge/Backend-Spring%20Boot-6DB33F?logo=springboot&logoColor=white)
![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white)
![Deployment](https://img.shields.io/badge/Deployment-Netlify%20%2B%20Render-00AD9F)

</div>

## Overview

ProofLoop brings claim decomposition, evidence discovery, and verdict reporting into one interface. Enter a claim and watch the investigation unfold through a live event stream. Review individual subclaims, source links, execution traces, and previous runs to understand how the result was reached.

### Highlights

- **Claim investigations** — Submit natural-language claims for verification.
- **Live progress** — Follow discovery, execution, retries, and verdict events as they arrive.
- **Evidence breakdown** — Explore subclaims, cited sources, and reasoning.
- **Structured verdicts** — View verified, partial, refuted, or unverified outcomes.
- **Run history** — Reopen previous investigations and inspect their details.
- **Reports and sharing** — Export reports and share investigation summaries from the interface.

## How it works

```mermaid
flowchart LR
    U[User] --> UI[React / Vite frontend]
    UI -->|Submit claim| API[Spring Boot API]
    API --> O[Verification orchestrator]
    O --> D[Claim decomposition]
    D --> E[Evidence discovery and execution]
    E --> V[Subclaim judgments]
    V --> P[(Run persistence)]
    API -->|Live SSE events| UI
    P -->|Run details and history| API
```

1. Submit a claim in the workspace.
2. The backend creates a run and decomposes the claim into smaller checks.
3. Connected providers supply evidence for the checks.
4. The interface receives progress events and displays judgments and sources.
5. Open the completed run to review its report and trace.

## Technology

| Layer | Stack |
| --- | --- |
| Interface | React, TypeScript, Vite, Tailwind CSS, Lucide |
| API | Java 21, Spring Boot, Spring MVC |
| Streaming | Server-sent events (SSE) |
| Persistence | Spring Data JPA, PostgreSQL / H2 dependencies |
| Integrations | Groq and Produck MCP |
| Hosting | Netlify frontend, Render backend |

## Repository layout

```text
ProofLoop/
├── proofloop-ui/          # React frontend
│   ├── src/
│   │   ├── components/    # Workspace, history, trace and verdict UI
│   │   ├── api.ts         # API and stream integration
│   │   └── types.ts       # Response and event types
│   └── package.json
├── src/main/java/         # Spring Boot application
├── src/main/resources/    # Application configuration
├── src/test/              # Backend tests
├── Dockerfile             # Backend container build
├── pom.xml                # Maven project
└── README.md
```

## Getting started

### Prerequisites

- Java 21
- Node.js and npm compatible with the Vite version in `proofloop-ui/package.json`
- Maven wrapper included in the repository
- Database and external provider configuration for full verification runs

### 1. Clone

```bash
git clone https://github.com/Shashank-Chamol-i/ProofLoop.git
cd ProofLoop
git switch main
```

### 2. Start the backend

From the repository root

```bash
./mvnw spring-boot:run
```

On Windows PowerShell, use `./mvnw.cmd spring-boot:run`. The default port is **9990**. Configure the database and provider values for your environment before running investigations.

### 3. Start the frontend

In another terminal

```bash
cd proofloop-ui
npm ci
npm run dev
```

Open the local URL printed by Vite. The frontend defaults to `http://localhost:9990` for API calls. To use another backend, set `VITE_API_BASE_URL` in `proofloop-ui/.env.local` before starting Vite.

```dotenv
VITE_API_BASE_URL=http://localhost:9990
```

## Configuration

The backend reads these environment variables from its runtime environment.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port, defaults to 9990 |
| `DB_URL`, `DB_USER`, `DB_PWD` | Database connection |
| `GROQ_API_KEY` | Groq integration credential |
| `GROQ_URL`, `GROQ_MODEL` | Groq endpoint and model overrides |
| `PRODUCK_MCP_URL`, `PRODUCK_API_KEY` | Produck MCP connection |
| `PRODUCK_TIMEOUT_SECONDS` | Provider timeout, defaults to 25 |

Keep credentials in your deployment environment. The frontend uses `VITE_API_BASE_URL` at build time.

## API reference

All paths below are relative to the backend base URL.

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/api/v1/verify` | Start a verification run |
| GET | `/api/v1/verify/{runId}` | Retrieve run details |
| GET | `/api/v1/verify/{runId}/stream` | Subscribe to live SSE events |
| GET | `/api/v1/runs` | List recent runs |
| GET | `/api/v1/health/produck` | Check the Produck integration |

Example request body for `POST /api/v1/verify`

```json
{
  "claim": "The Spring Boot repository is actively maintained."
}
```

The start endpoint returns HTTP 202 with a run ID and status. Use that ID to retrieve details or subscribe to the stream.

## Build and test

Backend

```bash
./mvnw test
./mvnw clean package
```

Frontend, from `proofloop-ui/`

```bash
npm run lint
npm run build
npm run preview
```

## Deployment

The frontend and backend can deploy independently from the same `main` branch.

| Setting | Frontend | Backend |
| --- | --- | --- |
| Host | Netlify | Render |
| Branch | `main` | `main` |
| Root directory | `proofloop-ui` | Repository root |
| Build | `npm ci && npm run build` | Dockerfile |
| Publish directory | `dist` | Container service |

Set the frontend build environment variable `VITE_API_BASE_URL` to `https://proofloop-0dbf.onrender.com` and rebuild when the backend URL changes.

## Live project

- **Application:** [proofloopfre.netlify.app](https://proofloopfre.netlify.app/)
- **Backend:** [proofloop-0dbf.onrender.com](https://proofloop-0dbf.onrender.com)

The application link is the entry point for end users. The backend serves the API used by the interface.

---

Built with React and Spring Boot for transparent, evidence-driven investigations.
