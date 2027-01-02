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
3. Restart the stack from the repository root with `npm run app:dev`. It rebuilds the containers with fresh `node_modules`, so new dependencies are picked up. The chat box shows up once the API has a key.

Optional settings, also in the env file:

- `ANTHROPIC_MODEL`: the Claude model, `claude-opus-5-5` by default. `claude-sonnet-5-5` and `claude-haiku-5-5` are cheaper and faster.
- `ANTHROPIC_EFFORT`: how much Claude thinks before it answers: `low`, `medium` (default), `high`, `xhigh` or `max`.
- `ANTHROPIC_WORKSPACE_ID`: only for a key of the whole organization rather than of one workspace: the workspace to use.
- `CHAT_STEPS_PER_HOUR` and `CHAT_GUEST_STEPS_PER_HOUR`: how many model steps a signed-in user (default 300) or a guest IP address (default 100) may take per hour. One prompt takes up to 25 steps.
- `CHAT_GUESTS=false`: keeps the chat to signed-in users (guests still see the chat box, which asks them to sign in). Guests can use it by default.

When Claude's safety classifiers decline a request on `claude-opus-5-5` or `claude-sonnet-5-5`, the API usually retries it on another Claude model (server-side fallback). Some declines still end the prompt with a message in the chat: when the decline has no recommended fallback model, when the fallback model is busy, when Claude was in the middle of writing a tool call, and always on `claude-haiku-5-5`, which has no fallback.

## Widgets

The document and the spreadsheet widget (`@upmade/widget-document` and `@upmade/widget-spreadsheet`) are off until the API has `WIDGETS_ENABLED=true`. When they are on, every editor offers them in the toolbar, and on the `/agentic` routes the chat's agent can use them too. To turn them on locally, set `WIDGETS_ENABLED=true` in `.env.dev` and restart the stack.

### Turning widgets on in production

Widgets need version 0.7.4 or newer in every browser. An older version can't show a board that has a widget on it: the widget and some other objects are missing until the app is reloaded with the new version. Nothing on the board is lost.

The service worker starts the version that it has saved and downloads a new one in the background. A browser therefore gets the new version on its second visit after a deployment, and an open tab keeps the old one until it is reloaded. So turn widgets on in two steps:

1. Publish the libraries, the widget packages included. Then deploy the app with 0.7.4 or newer and leave `WIDGETS_ENABLED` unset. The app works as before.
2. Wait until the people who use the app have opened it at least twice, for example two weeks. Then set `WIDGETS_ENABLED=true` in `~/upmade-app/.env` on the server and restart the API:

   ```bash
   cd ~/upmade-app
   docker compose -f docker-compose.prod.yml up -d api
   docker compose -f docker-compose.prod.yml restart nginx
   curl -s https://<your domain>/api/config
   ```

   nginx looks up the address of the API only when it starts, so it has to be restarted too. The answer of the last command contains `"widgetsEnabled":true`. Editors pick up the setting the next time they are loaded.

Someone who comes back after a longer break may still start with the old version once. Reloading the page fixes it.

To turn widgets off again, remove the variable and restart the API and nginx the same way. Widgets on boards then show a placeholder and keep their data. Don't go back to a client older than 0.7.4 once there are boards with widgets.

### Images in documents

Images in a document are stored like images on the board: in the browser and, for signed-in users, in R2 through `POST /api/assets`. Images of guests stay in their browser, so nobody else sees them. The API accepts images of up to 32 MB. `ASSET_MAX_SIZE_BYTES` can lower this limit. An image that the API refuses is only visible in the browser it was added in.

### Content security policy

The app sends no `Content-Security-Policy` header. Widgets run in iframes that inherit the policy of the page. If you add one, the two widgets need this in it, next to what the app itself needs:

| Directive | Value | What it is for |
| --- | --- | --- |
| `script-src` | `'unsafe-inline'` | The code of the widgets |
| `script-src` | `blob:` | The PDF export, the formulas and the Excel export, which load when they are needed |
| `script-src` | `'wasm-unsafe-eval'` | The formulas of the spreadsheet, also when a sheet with formulas is exported |
| `style-src` | `'unsafe-inline'` | The styles of the widgets |
| `img-src` | `data:` and `blob:` | Icons, and images in documents |
| `connect-src` | The origin of `R2_PUBLIC_BASE_URL` | The files of widgets, because `GET /api/assets/:id` redirects there |

Don't use a nonce, a hash or `'strict-dynamic'` in `script-src`: browsers then ignore `'unsafe-inline'`, and the widgets don't start. `frame-src 'none'` is fine for widgets.
