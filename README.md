# ProofLoop

ProofLoop contains a Spring Boot backend and a React/Vite frontend in one repository.

## Layout

- `src/`, `pom.xml`, `Dockerfile` — backend at the repository root
- `proofloop-ui/` — frontend application

## Local development

Run the backend from the repository root with `./mvnw spring-boot:run` (or `mvnw.cmd spring-boot:run` on Windows).

From `proofloop-ui/`, run `npm ci` and `npm run dev`. Set `VITE_API_BASE_URL` to the backend URL when it differs from `http://localhost:9990`.

## Deployment

Both services can deploy from `main`. Keep the backend build context at the repository root and set the frontend root directory to `proofloop-ui`. Build the frontend with `npm ci && npm run build` and publish `dist` relative to that directory. Set `VITE_API_BASE_URL` in the frontend build environment to the deployed backend URL. Share the frontend URL with app users.
