# Manual local development

Use the prerequisites in the [README](../README.md). The [demo launcher](demo/README.md)
is the shortest path to the walkthrough; these commands let you restart one
service at a time.

## Firebase

From the repository root:

```sh
npm ci
test -e backend/.env || cp backend/.env.example backend/.env
npm run emulators
```

## FastAPI

From the repository root in a second terminal:

```sh
cd backend
uv sync --locked --python 3.12
uv run --locked python -m app.seed
export LINK_KEY_WRAPPING_KEY="$(uv run --locked python -c 'import base64,secrets; print(base64.b64encode(secrets.token_bytes(32)).decode())')"
uv run --locked uvicorn app.main:create_app --factory --reload
```

Generate the wrapping key once per fresh emulator data set. Keep the same key
across backend restarts while the data persists. For persistent data, store it
in ignored `backend/.env` or a deployment secret store instead of regenerating
it. See the [API guide](firebase-api.md) for environment configuration.

## Apps

For the client app in another terminal:

```sh
cd mobile
test -e .env || cp .env.example .env
npm ci
npm run web
```

For the accountant app in another terminal:

```sh
cd web
test -e .env || cp .env.example .env
npm ci
npm run dev
```

Use `localhost` on ports 8081 and 5173 to match the default allowed API origins.
Native setup and development-only permissions are in the [Expo guide](mobile.md).
For parser and OCR tests without Firebase, run `uv run --locked pytest` from
`backend/`.
