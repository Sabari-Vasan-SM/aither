# Aither Share

A **LocalSend-inspired** serverless web application for fast, private file transfers between Windows, macOS, Linux, Android, and iOS devices on the same Wi-Fi network — built with a **Monochrome Stitch UI** (light & dark themes), **WebRTC P2P DataChannels**, and **off-main-thread disk streaming**.

## Architecture (Vercel Serverless + LAN P2P)

- **Zero Backend Server:** Deployed as a Vite + React SPA with two stateless-ready Vercel Serverless Functions (`api/network.ts` and `api/signal.ts`).
- **Same-Wi-Fi Device Discovery:** `api/network.ts` hashes each client's normalized IPv4 or IPv6 `/64` prefix into an opaque `networkId` (raw IPs are never stored or logged), or scopes to an optional custom Room Code.
- **Direct Local Network Transfers:** File payloads travel directly peer-to-peer over WebRTC `RTCDataChannel` (DTLS/SCTP encrypted) with TURN relays completely disabled (`iceServers` never includes TURN), plus post-ICE stats verification rejecting non-local relay routes.
- **Large File Streaming (No Full-RAM Buffering):**
  - **Sender:** Streams `File.slice()` chunks with `bufferedAmount` backpressure.
  - **Receiver:** Uses File System Access API (`showSaveFilePicker` / `showDirectoryPicker`) on Chromium desktop, **OPFS inside a dedicated Web Worker** (`createSyncAccessHandle`) across Chrome, Edge, Firefox, and iOS/macOS Safari, and guarded memory fallback where OPFS is restricted.
- **Zero-Server Fallback:** Built-in **Direct QR / Invite Code Pairing** exchanges compressed SDP tokens directly between browsers with zero server state.

## Local Development

```bash
npm install
npm run dev
```

Vite prints both `localhost` and your LAN Wi-Fi URL (`http://192.168.x.x:5173`) so you can open and test across your computer and phone on the same Wi-Fi.

## Deploy to Vercel

1. Push this repository to GitHub (or deploy with `npx vercel --prod`).
2. Point your custom domain to the Vercel project in **Project Settings → Domains** (automatic HTTPS enables full WebCrypto, OPFS, and Safari/iOS compatibility).
3. *(Recommended for production multi-instance reliability)* Attach **Upstash Redis / Vercel KV** from **Vercel Marketplace → Storage**. `api/signal.ts` automatically detects `KV_REST_API_URL` / `UPSTASH_REDIS_REST_URL` and stores only short-TTL (25–45s) peer presence & SDP envelopes — **zero file bytes ever touch the server**.

## Tests & Build

```bash
npm test
npm run build
```
