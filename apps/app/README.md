# Upmade App

From the repository root, start the local services and client:

```bash
npm run app:dev
npm run app:client
```

Open http://localhost:8080.

## Chat box (Claude)

The agentic editor (`/agentic`) has a chat box that talks to Claude through the API (`POST /api/chat`). The API key stays on the server. To turn it on:

1. Create an API key at https://platform.claude.com/settings/keys, in the workspace that should pay for the chat. Every model step is billed to that key, guests' steps too, so set a spend limit for the workspace in the Claude Console.
2. Copy `.env.example` to `.env.dev` if you haven't, and set `ANTHROPIC_API_KEY` in it. In production, set it in the environment that `docker-compose.prod.yml` reads, which passes it to the API.
3. Restart the stack from the repository root with `npm run app:stop`, then `npm run app:dev`. Stopping first matters after a dependency change: it gives the API container a fresh `node_modules`. The chat box shows up once the API has a key.

Optional settings, also in the env file:

- `ANTHROPIC_MODEL`: the Claude model, `claude-opus-5-5` by default. `claude-sonnet-5-5` and `claude-haiku-5-5` are cheaper and faster.
- `ANTHROPIC_EFFORT`: how much Claude thinks before it answers: `low`, `medium` (default), `high`, `xhigh` or `max`.
- `ANTHROPIC_WORKSPACE_ID`: only for a key of the whole organization rather than of one workspace: the workspace to use.
- `CHAT_STEPS_PER_HOUR` and `CHAT_GUEST_STEPS_PER_HOUR`: how many model steps a signed-in user (default 300) or a guest IP address (default 100) may take per hour. One prompt takes up to 25 steps.
- `CHAT_GUESTS=false`: keeps the chat to signed-in users (guests still see the chat box, which asks them to sign in). Guests can use it by default.

When Claude's safety classifiers decline a request on `claude-opus-5-5` or `claude-sonnet-5-5`, the API usually retries it on another Claude model (server-side fallback). Some declines still end the prompt with a message in the chat: when the decline has no recommended fallback model, when the fallback model is busy, when Claude was in the middle of writing a tool call, and always on `claude-haiku-5-5`, which has no fallback.
