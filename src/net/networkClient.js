// =====================================================================================
//  NETWORKING - STUB (Phase 1 has no online play).
//  The game already talks to this interface every frame, so Phase 2 only has to replace
//  `OfflineClient` with a Colyseus-based client. Nothing else in the game needs to change.
//
//  Phase 2 plan (authoritative server):
//   - Each client simulates its OWN bus (so driving feels instant) and sends `sendState()`
//     ~10 times per second: position, heading, speed, steering, gear, trip progress.
//   - Inputs are sent too, so the server can run the same Simulation for validation:
//     speed plausibility, route logic, and it re-runs calculateScore() on the event list
//     you send with `sendScoreEvents()` (that is why scoring is event-based).
//   - The server only sends back players near you (area of interest). Remote buses are drawn
//     from `onSnapshot` data with interpolation, ~100 ms in the past.
//   - Bus-to-bus collisions are ghosted (no physics) with a small score penalty instead.
//   Message shapes live in src/net/protocol.js.
// =====================================================================================

export class OfflineClient {
  constructor() {
    this.connected = false;
    this.playerId = 'local';
    this.remotePlayers = []; // later: [{ id, x, z, heading, speed, ... }] filled from snapshots
  }
  async connect(/* { mode, name } */) {
    this.connected = false;
    return { mode: 'solo-offline' };
  }
  sendInput(/* controls, tick */) {}
  sendState(/* state, tick */) {}
  sendScoreEvents(/* events */) {}
  onSnapshot(/* callback */) {}
  disconnect() {}
}

export function createNetworkClient() {
  return new OfflineClient();
}
