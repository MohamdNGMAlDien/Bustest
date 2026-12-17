// Message shapes for the future multiplayer server (Phase 2/3). Not used in Phase 1.
// Kept as plain JSON-friendly objects so Colyseus (or anything else) can send them as-is.

export const MODES = { SOLO: 'solo', DUO: 'duo', SQUAD: 'squad' };
export const MAX_PLAYERS_PER_ROOM = 50;

/** client -> server, ~10 Hz */
export const exampleClientState = {
  tick: 0,
  x: 0, z: 0, heading: 0, // world position (metres) and heading (radians)
  speed: 0, steer: 0, gear: 1,
  roadS: 0, // progress along the route
};

/** client -> server, whenever new score events exist (the server recomputes the score) */
export const exampleScoreBatch = { fromIndex: 0, events: [] };

/** server -> client: only players inside your area of interest */
export const exampleSnapshot = {
  serverTime: 0,
  players: [{ id: 'abc', x: 0, z: 0, heading: 0, speed: 0, steer: 0, teamId: 1 }],
};

/** Phase 4: radio. Quick presets first, free text later, voice much later. */
export const RADIO_PRESETS = ['BREAKDOWN', 'NEED_HELP', 'ROAD_BLOCKED', 'ON_MY_WAY', 'THANKS'];
export const exampleRadio = { channel: 'team' /* or 'nearby' */, preset: 'NEED_HELP', text: null };
