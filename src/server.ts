import { readdir, stat } from "fs/promises";
import { watch } from "fs";
import { join } from "path";
import QRCode from "qrcode";
import { addMessage, getMessages, getRecentMessages, updateMessage, deleteMessage, addPlayer, getQuestions, addQuestion, updateQuestion, deleteQuestion } from "./db";
import { TriviaGame, type GameState } from "./game";
import { networkInterfaces } from "os";

const PORT = 10000;

// Get local IP address
function getLocalIP(): string {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    const net = nets[name];
    if (!net) continue;
    for (const iface of net) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "localhost";
}

const LOCAL_IP = getLocalIP();
const LOCAL_URL = `http://${LOCAL_IP}:${PORT}`;
const PUBLIC_URL = "https://birthday.kwip.net";

// WebSocket connections
const tvClients = new Set<WebSocket>();
const gameClients = new Map<WebSocket, string>(); // ws -> playerId

// SSE connections for TV
const sseClients = new Set<ReadableStreamDefaultController>();

function broadcastSSE(data: object): void {
  const message = `data: ${JSON.stringify(data)}\n\n`;
  for (const controller of sseClients) {
    try {
      controller.enqueue(new TextEncoder().encode(message));
    } catch {
      sseClients.delete(controller);
    }
  }
}

// Trivia game instance
const game = new TriviaGame((state: GameState) => {
  broadcastGameState();
});

function broadcastGameState(): void {
  const stateJson = JSON.stringify({
    type: "gameState",
    state: game.serializeState(),
  });
  for (const ws of gameClients.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(stateJson);
    }
  }
  // Also send to TV clients
  for (const ws of tvClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(stateJson);
    }
  }
}

function broadcastNewMessage(message: { name: string; message: string }): void {
  const data = { type: "newMessage", message };
  const json = JSON.stringify(data);
  for (const ws of tvClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(json);
    }
  }
  broadcastSSE(data);
}

async function broadcastBackgroundUpdate(): Promise<void> {
  const backgrounds = await getBackgroundFiles();
  const data = { type: "backgroundUpdate", backgrounds };
  const json = JSON.stringify(data);
  for (const ws of tvClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(json);
    }
  }
  broadcastSSE(data);
}

async function broadcastPhotoUpdate(): Promise<void> {
  const photos = await getPhotoFiles();
  const data = { type: "photoUpdate", photos };
  const json = JSON.stringify(data);
  for (const ws of tvClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(json);
    }
  }
  broadcastSSE(data);
}

// Get background files from backgrounds directory
async function getBackgroundFiles(): Promise<string[]> {
  const backgroundsDir = join(import.meta.dir, "../backgrounds");
  try {
    const files = await readdir(backgroundsDir);
    const mediaExtensions = [".jpg", ".jpeg", ".png", ".gif", ".mp4", ".webm"];
    return files
      .filter((f) => mediaExtensions.some((ext) => f.toLowerCase().endsWith(ext)))
      .map((f) => `/backgrounds/${f}`);
  } catch {
    return [];
  }
}

// Get photo files from photos directory (Ava pictures)
async function getPhotoFiles(): Promise<string[]> {
  const photosDir = join(import.meta.dir, "../photos");
  try {
    const files = await readdir(photosDir);
    const imageExtensions = [".jpg", ".jpeg", ".png", ".gif"];
    return files
      .filter((f) => imageExtensions.some((ext) => f.toLowerCase().endsWith(ext)))
      .map((f) => `/photos/${f}`);
  } catch {
    return [];
  }
}

// Get music files from music directory
async function getMusicFiles(): Promise<string[]> {
  const musicDir = join(import.meta.dir, "../music");
  try {
    const files = await readdir(musicDir);
    return files
      .filter((f) => f.toLowerCase().endsWith(".mp3"))
      .map((f) => `/music/${f}`);
  } catch {
    return [];
  }
}

// Content type mapping
const contentTypes: Record<string, string> = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".svg": "image/svg+xml",
};

function getContentType(path: string): string {
  const ext = path.substring(path.lastIndexOf(".")).toLowerCase();
  return contentTypes[ext] || "application/octet-stream";
}

// Serve static files
async function serveStatic(path: string): Promise<Response | null> {
  const basePath = join(import.meta.dir, "..");

  // Handle different static paths
  let filePath: string;
  if (path.startsWith("/backgrounds/") || path.startsWith("/photos/") || path.startsWith("/music/")) {
    filePath = join(basePath, path);
  } else if (path.startsWith("/css/") || path.startsWith("/js/")) {
    filePath = join(basePath, "public", path);
  } else {
    filePath = join(basePath, "public", path);
  }

  try {
    const file = Bun.file(filePath);
    const exists = await file.exists();
    if (exists) {
      return new Response(file, {
        headers: { "Content-Type": getContentType(filePath) },
      });
    }
  } catch {
    // File not found
  }
  return null;
}

// Generate QR code as data URL
async function generateQRCode(): Promise<string> {
  return await QRCode.toDataURL(PUBLIC_URL, { width: 200, margin: 2 });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req, server) {
    const url = new URL(req.url);
    const path = url.pathname;

    // WebSocket upgrade
    if (path === "/ws") {
      const clientType = url.searchParams.get("type") || "tv";
      const success = server.upgrade(req, { data: { type: clientType } });
      if (success) return undefined;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }

    // SSE endpoint for TV
    if (path === "/sse") {
      let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

      const stream = new ReadableStream({
        start(controller) {
          sseClients.add(controller);
          // Send initial connection message
          controller.enqueue(new TextEncoder().encode(`data: {"type":"connected"}\n\n`));

          // Send heartbeat every 5 seconds to keep connection alive through Cloudflare
          heartbeatInterval = setInterval(() => {
            try {
              controller.enqueue(new TextEncoder().encode(`: heartbeat\n\n`));
            } catch {
              if (heartbeatInterval) clearInterval(heartbeatInterval);
              sseClients.delete(controller);
            }
          }, 5000);
        },
        cancel(controller) {
          if (heartbeatInterval) clearInterval(heartbeatInterval);
          sseClients.delete(controller);
        }
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "Access-Control-Allow-Origin": "*",
          "X-Accel-Buffering": "no",
          "Transfer-Encoding": "chunked",
        },
      });
    }

    // API routes
    if (path === "/api/messages" && req.method === "POST") {
      try {
        const body = await req.json();
        const { name, message } = body;
        if (!name || !message) {
          return new Response(JSON.stringify({ error: "Name and message required" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        const newMessage = addMessage(name, message);
        broadcastNewMessage({ name, message });
        return new Response(JSON.stringify(newMessage), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: "Invalid JSON" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    if (path === "/api/messages" && req.method === "GET") {
      const messages = getMessages();
      return new Response(JSON.stringify(messages), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Message update (PUT /api/messages/:id)
    const messageUpdateMatch = path.match(/^\/api\/messages\/(\d+)$/);
    if (messageUpdateMatch && req.method === "PUT") {
      try {
        const id = parseInt(messageUpdateMatch[1]);
        const body = await req.json();
        const { name, message } = body;
        if (!name || !message) {
          return new Response(JSON.stringify({ error: "Name and message required" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        const updated = updateMessage(id, name, message);
        if (updated) {
          return new Response(JSON.stringify(updated), {
            headers: { "Content-Type": "application/json" },
          });
        } else {
          return new Response(JSON.stringify({ error: "Message not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
      } catch (e) {
        return new Response(JSON.stringify({ error: "Invalid JSON" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    // Message delete (DELETE /api/messages/:id)
    const messageDeleteMatch = path.match(/^\/api\/messages\/(\d+)$/);
    if (messageDeleteMatch && req.method === "DELETE") {
      const id = parseInt(messageDeleteMatch[1]);
      const deleted = deleteMessage(id);
      if (deleted) {
        return new Response(JSON.stringify({ success: true }), {
          headers: { "Content-Type": "application/json" },
        });
      } else {
        return new Response(JSON.stringify({ error: "Message not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    if (path === "/api/backgrounds" && req.method === "GET") {
      const backgrounds = await getBackgroundFiles();
      return new Response(JSON.stringify(backgrounds), {
        headers: { "Content-Type": "application/json" },
      });
    }

    if (path === "/api/photos" && req.method === "GET") {
      const photos = await getPhotoFiles();
      return new Response(JSON.stringify(photos), {
        headers: { "Content-Type": "application/json" },
      });
    }

    if (path === "/api/music" && req.method === "GET") {
      const music = await getMusicFiles();
      return new Response(JSON.stringify(music), {
        headers: { "Content-Type": "application/json" },
      });
    }

    if (path === "/api/qrcode" && req.method === "GET") {
      const qrcode = await generateQRCode();
      return new Response(JSON.stringify({ qrcode, url: PUBLIC_URL }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Questions API
    if (path === "/api/questions" && req.method === "GET") {
      const questions = getQuestions();
      return new Response(JSON.stringify(questions), {
        headers: { "Content-Type": "application/json" },
      });
    }

    if (path === "/api/questions" && req.method === "POST") {
      try {
        const body = await req.json();
        const { text, answer } = body;
        if (!text || answer === undefined) {
          return new Response(JSON.stringify({ error: "Text and answer required" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        const newQuestion = addQuestion(text, answer);
        return new Response(JSON.stringify(newQuestion), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: "Invalid JSON" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    // Question update (PUT /api/questions/:id)
    const questionUpdateMatch = path.match(/^\/api\/questions\/(\d+)$/);
    if (questionUpdateMatch && req.method === "PUT") {
      try {
        const id = parseInt(questionUpdateMatch[1]);
        const body = await req.json();
        const { text, answer, active } = body;
        if (!text || answer === undefined) {
          return new Response(JSON.stringify({ error: "Text and answer required" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        const updated = updateQuestion(id, text, answer, active ?? 1);
        if (updated) {
          return new Response(JSON.stringify(updated), {
            headers: { "Content-Type": "application/json" },
          });
        } else {
          return new Response(JSON.stringify({ error: "Question not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
      } catch (e) {
        return new Response(JSON.stringify({ error: "Invalid JSON" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    // Question delete (DELETE /api/questions/:id)
    const questionDeleteMatch = path.match(/^\/api\/questions\/(\d+)$/);
    if (questionDeleteMatch && req.method === "DELETE") {
      const id = parseInt(questionDeleteMatch[1]);
      const deleted = deleteQuestion(id);
      if (deleted) {
        return new Response(JSON.stringify({ success: true }), {
          headers: { "Content-Type": "application/json" },
        });
      } else {
        return new Response(JSON.stringify({ error: "Question not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    // HTML routes
    if (path === "/" || path === "/index.html") {
      return await serveStatic("index.html");
    }

    if (path === "/tv" || path === "/tv.html") {
      return await serveStatic("tv.html");
    }

    if (path === "/game" || path === "/game.html") {
      return await serveStatic("game.html");
    }

    if (path === "/admin" || path === "/admin.html") {
      return await serveStatic("admin.html");
    }

    // Static files
    const staticResponse = await serveStatic(path);
    if (staticResponse) return staticResponse;

    return new Response("Not Found", { status: 404 });
  },

  websocket: {
    open(ws) {
      const data = ws.data as { type: string };
      if (data.type === "tv") {
        tvClients.add(ws as unknown as WebSocket);
      }
    },

    message(ws, message) {
      const data = ws.data as { type: string };
      let parsed: any;

      try {
        parsed = JSON.parse(message.toString());
      } catch {
        return;
      }

      if (parsed.type === "join") {
        const playerId = parsed.playerId || crypto.randomUUID();
        const playerName = parsed.name || "Guest";
        gameClients.set(ws as unknown as WebSocket, playerId);
        addPlayer(playerId, playerName);
        game.addPlayer(playerId, playerName);
        ws.send(JSON.stringify({ type: "joined", playerId }));
      }

      if (parsed.type === "startGame") {
        game.startGame();
      }

      if (parsed.type === "answer") {
        const playerId = gameClients.get(ws as unknown as WebSocket);
        if (playerId) {
          game.submitAnswer(playerId, parsed.index);
        }
      }

      if (parsed.type === "resetGame") {
        game.resetGame();
      }
    },

    close(ws) {
      const data = ws.data as { type: string };
      if (data.type === "tv") {
        tvClients.delete(ws as unknown as WebSocket);
      } else {
        const playerId = gameClients.get(ws as unknown as WebSocket);
        if (playerId) {
          game.removePlayer(playerId);
        }
        gameClients.delete(ws as unknown as WebSocket);
      }
    },
  },
});

console.log(`
Ava's Birthday Celebration Server
=================================
Server running at: http://localhost:${PORT}
Local network:     ${LOCAL_URL}
Public URL:        ${PUBLIC_URL}

TV Display:     http://localhost:${PORT}/tv
Guestbook:      ${PUBLIC_URL}
Trivia Game:    ${PUBLIC_URL}/game

QR code points to: ${PUBLIC_URL}
`);

// Watch backgrounds directory for changes
const backgroundsDir = join(import.meta.dir, "../backgrounds");
let backgroundDebounceTimer: ReturnType<typeof setTimeout> | null = null;

watch(backgroundsDir, (eventType, filename) => {
  if (!filename) return;

  const mediaExtensions = [".jpg", ".jpeg", ".png", ".gif", ".mp4", ".webm"];
  const isMedia = mediaExtensions.some((ext) => filename.toLowerCase().endsWith(ext));

  if (isMedia) {
    if (backgroundDebounceTimer) clearTimeout(backgroundDebounceTimer);
    backgroundDebounceTimer = setTimeout(() => {
      console.log(`Background ${eventType}: ${filename}`);
      broadcastBackgroundUpdate();
    }, 500);
  }
});

// Watch photos directory for changes
const photosDir = join(import.meta.dir, "../photos");
let photoDebounceTimer: ReturnType<typeof setTimeout> | null = null;

watch(photosDir, (eventType, filename) => {
  if (!filename) return;

  const imageExtensions = [".jpg", ".jpeg", ".png", ".gif"];
  const isImage = imageExtensions.some((ext) => filename.toLowerCase().endsWith(ext));

  if (isImage) {
    if (photoDebounceTimer) clearTimeout(photoDebounceTimer);
    photoDebounceTimer = setTimeout(() => {
      console.log(`Photo ${eventType}: ${filename}`);
      broadcastPhotoUpdate();
    }, 500);
  }
});

console.log("Watching backgrounds/ and photos/ folders for changes...");
