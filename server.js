import express from "express";
import http from "node:http";
import { WebSocketServer } from "ws";
import { randomBytes } from "node:crypto";

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
app.use(express.static("public"));

const rooms = new Map();
const clients = new Map();

function code() {
  return randomBytes(3).toString("hex").toUpperCase();
}
function send(ws, data) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));
}
function roomState(room) {
  return [...room.players.values()].map(p => ({
    id: p.id, name: p.name, color: p.color,
    pos: p.pos, rot: p.rot, left: p.left, right: p.right,
    state: p.state
  }));
}
function broadcast(room, data, except = null) {
  for (const p of room.players.values()) if (p.ws !== except) send(p.ws, data);
}
function joinRoom(ws, name, roomCode = null, isPrivate = false) {
  let room;
  if (roomCode) room = rooms.get(roomCode);
  if (!room && !isPrivate) {
    room = [...rooms.values()].find(r => !r.private && r.players.size < 6);
  }
  if (!room) {
    const id = roomCode || code();
    room = { id, private: isPrivate, players: new Map(), seed: Math.floor(Math.random()*1e9), phase: "survival", startedAt: Date.now() };
    rooms.set(id, room);
  }
  if (room.players.size >= 6) return send(ws, { type: "error", message: "That lobby is full." });
  const id = randomBytes(8).toString("hex");
  const player = { id, ws, name: String(name || "Wanderer").slice(0,18), color: ["#a6d7ce","#d4b7ed","#e8c58a","#b5c8ef"][Math.floor(Math.random()*4)], pos: [0,1.5,0], rot: 0, left: [0,1,0], right: [0,1,0], state: "alive" };
  room.players.set(id, player);
  clients.set(ws, { room, player });
  send(ws, { type: "joined", id, room: room.id, private: room.private, players: roomState(room), seed: room.seed });
  broadcast(room, { type: "players", players: roomState(room) }, ws);
}
wss.on("connection", ws => {
  ws.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.type === "join") return joinRoom(ws, msg.name, msg.room || null, !!msg.private);
    const client = clients.get(ws);
    if (!client) return;
    const { room, player } = client;
    if (msg.type === "state") {
      player.pos = Array.isArray(msg.pos) ? msg.pos.slice(0,3) : player.pos;
      player.rot = Number(msg.rot) || 0;
      player.left = msg.left || player.left;
      player.right = msg.right || player.right;
      player.state = msg.state || player.state;
      broadcast(room, { type: "player-state", player: {
        id: player.id, name: player.name, color: player.color,
        pos: player.pos, rot: player.rot, left: player.left, right: player.right, state: player.state
      }}, ws);
    } else if (msg.type === "event") {
      broadcast(room, { type: "event", event: msg.event, data: msg.data || {} }, ws);
    } else if (msg.type === "chat") {
      broadcast(room, { type: "chat", from: player.name, text: String(msg.text || "").slice(0,160) });
    } else if (msg.type === "leave") {
      removeClient(ws);
    }
  });
  ws.on("close", () => removeClient(ws));
});
function removeClient(ws) {
  const c = clients.get(ws);
  if (!c) return;
  c.room.players.delete(c.player.id);
  broadcast(c.room, { type: "left", id: c.player.id });
  if (!c.room.players.size) rooms.delete(c.room.id);
  clients.delete(ws);
}
const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`GRIMTAG running at http://localhost:${port}`));
