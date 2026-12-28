import { readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'
import { parse } from 'dotenv'
import type { Connect, Plugin } from 'vite'

const MODEL = 'claude-opus-5-5'

/** Room for a whole page and Claude's thinking. */
const MAX_TOKENS = 64_000

/** The env files at the repository root, in Vite's order: later files override earlier ones. */
function rootEnvFiles(mode: string): string[] {
  return ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`].map(file => fileURLToPath(new URL(`../../${file}`, import.meta.url)))
}

/**
 * Reads one variable from the env files at the repository root, and only from there: never from the shell
 * environment, so a key exported for other tools isn't used by accident.
 * Values are taken as written: `${OTHER}` is not expanded.
 */
function readRootEnv(files: string[], name: string): string {
  let value = ''
  for (const file of files) {
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    const parsed = parse(text)
    if (name in parsed) {
      value = parsed[name]
    }
  }
  return value
}

/** Answers with an error whose message the page shows to the user. */
function sendError(res: ServerResponse, status: number, message: string) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ error: { message } }))
}

/**
 * Serves `POST /api/chat` from the dev and the preview server with `@upmade/server`, so the page needs no server of its
 * own and the API key never reaches the browser. The key is read with each request, so a new one works right away.
 */
export function chatEndpoint(mode: string): Plugin {
  const envFiles = rootEnvFiles(mode)

  const handle: Connect.NextHandleFunction = async (req, res, next) => {
    if (req.method !== 'POST') {
      next()
      return
    }
    const apiKey = readRootEnv(envFiles, 'ANTHROPIC_API_KEY')
    if (!apiKey) {
      sendError(res, 503, 'Add ANTHROPIC_API_KEY to the .env file at the repository root.')
      return
    }
    try {
      // Loaded with the first prompt, so the other infographics run without a build of libs/server.
      const { anthropic, createChatHandler } = await import('@upmade/server')
      const chat = createChatHandler({
        model: anthropic(MODEL, {
          apiKey,
          maxTokens: MAX_TOKENS,
          params: { output_config: { effort: 'medium' } },
        }),
      })
      await chat.node(req, res)
    } catch (error) {
      console.error(error)
      if (!res.headersSent) {
        sendError(res, 500, 'The chat endpoint did not start. Build libs/server and try again.')
      }
    }
  }

  return {
    name: 'upmade-chat-endpoint',
    configureServer(server) {
      server.middlewares.use('/api/chat', handle)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/chat', handle)
    },
  }
}
