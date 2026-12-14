# GRIMTAG

A browser-based VR horror multiplayer prototype using A-Frame/WebXR and a small Node.js WebSocket server.

## Run locally

1. Install Node.js 18 or newer.
2. In this folder run `npm install`.
3. Run `npm start`.
4. Open `http://localhost:3000` on your computer.

For a Meta Quest browser test, deploy the site and WebSocket server to a public HTTPS host. WebXR requires a secure context. Set `WS_URL` in `public/game.js` if the WebSocket endpoint is on a different host.

## Controls

### Desktop
- WASD: move
- Mouse: look (click the game first)
- Space: jump
- E: interact / toggle flashlight
- Shift: sprint

### VR
- Enter VR from the A-Frame VR button.
- Use tracked controllers to push against nearby surfaces.
- Trigger/grip inputs are used for hand interaction.
- Physical arm locomotion is intentionally simple in this first playable build and is tuned as a prototype.

## Multiplayer

The server provides real WebSocket rooms, public matchmaking (joins an available public room), private room codes, player state replication and text chat. It does not yet include persistent accounts, cross-session friend lists, WebRTC voice, moderation infrastructure or production-grade anti-cheat.

## Notes

This is an original Gorilla Tag-inspired project, not affiliated with Another Axiom or Gorilla Tag. It uses original placeholder geometry and procedural effects. For production Quest performance, replace the prototype geometry and add profiling on device.
