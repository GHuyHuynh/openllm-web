# OpenLLM Web Chat

An open-source, self-hosted, open access LLM chat application, featuring local-first (browser storage) data storage and real-time streaming responses.

Live at https://openllm-web.vercel.app

https://github.com/user-attachments/assets/8662e4ab-06d3-4fbc-b248-13d98e5dc6a9

## Features

- **Real-time AI Chat**: Stream responses from OpenAI-compatible AI models
- **Local Data Persistence**: All conversations stored locally using IndexedDB
- **Multi-page Navigation**: Home, chat, about, and contact pages
- **Responsive Design**: Works on desktop and mobile devices
- **Error Handling**: Graceful error recovery with user-friendly messages
- **Message Management**: Edit, regenerate, and manage conversation history

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite
- **Styling**: TailwindCSS v4 with Radix UI components
- **Database**: Dexie (IndexedDB wrapper)
- **AI Integration**: In-browser inference with WebLLM (WebGPU) and the Vercel AI SDK transport interface
- **Routing**: React Router v7
- **Tooling**: [Bun](https://bun.com) installs packages, runs Vite, lints, formats, type checks and tests

## Quick Start

```bash
# Install dependencies
bun install

# Start development server
bun run dev

# Build for production
bun run build

# Preview production build
bun run preview
```

## Configuration

The model (`Llama-3.2-1B-Instruct`, 4-bit quantized) runs in the user's browser with [WebLLM](https://github.com/mlc-ai/web-llm) on WebGPU. There is no inference server. The app picks the `q4f16_1` build when the GPU supports `shader-f16` and the `q4f32_1` build otherwise. The weights (~1 GB) download on the first chat and are cached by the browser after that. Browsers without WebGPU get an error message.

## Deployment

Hosted on [Vercel](https://vercel.com) as a static site, served from the site root. `vercel.json` sets the build (`bun run build` → `dist/`), rewrites every route to `index.html` so client-side routes like `/chat/:id` work on reload, and caches the hashed files in `/assets` for a year.

```bash
vercel login
vercel link
vercel
bun run deploy
```

Run `vercel login` and `vercel link` once to connect this folder to the Vercel project. `vercel` deploys a preview build, and `bun run deploy` (`vercel --prod`) deploys to production.

The GitHub repository is connected to the Vercel project, so pushes to `main` deploy to production and pull requests get preview URLs.

## Architecture

- Local-first design with offline capability
- Provider-based state management
- In-browser inference with WebLLM in a Web Worker
- Real-time message streaming with abort support

### Data Flow

1. User types a message in the chat UI
2. `WebLLMChatTransport` sends the conversation to the WebLLM engine running in a Web Worker
3. The model generates on the user's GPU via WebGPU and streams tokens back
4. The transport converts tokens to UI message chunks, which update the UI in real time
5. Completed messages are saved to IndexedDB (Dexie)
