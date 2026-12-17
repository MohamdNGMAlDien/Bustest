// A looped test road (~3.3 km). This is plain data: later you can write other files like
// this one by hand, or generate them from real map data (OpenStreetMap, etc.).
//
// Coordinates are metres on the flat ground plane [x, z]. Positions along the road ("s")
// are metres from the first control point, in the direction of travel.

export const TRACK_LOOP = {
  id: 'city-loop',
  name: 'City Loop',
  closed: true,

  // The centre line is a smooth spline through these points.
  controlPoints: [
    [0, 0],
    [250, -10],
    [500, -40],
    [720, 40],
    [860, 210],
    [850, 420],
    [720, 580],
    [500, 640],
    [300, 580],
    [170, 700],
    [-10, 760],
    [-210, 680],
    [-310, 500],
    [-270, 300],
    [-130, 140],
  ],

  // Two lanes. offset = distance from centre line (+ = right of travel direction).
  // direction +1 = same way as the road, -1 = oncoming.
  lanes: [
    { id: 'right', offset: 1.75, width: 3.5, direction: +1 },
    { id: 'left', offset: -1.75, width: 3.5, direction: -1 },
  ],
  shoulder: 0.6, // extra paved width outside the lanes

  defaultSpeedLimit: 50, // km/h
  // Speed zones in metres along the road: from <= s < to.
  speedZones: [
    { from: 0, to: 600, limit: 50 },
    { from: 600, to: 1250, limit: 30 }, // "town" section
    { from: 1250, to: 2300, limit: 70 }, // "highway" section
    { from: 2300, to: 3500, limit: 40 },
  ],

  // Traffic control. Each sign is at position s (the STOP LINE position for stops and lights).
  signs: [
    { id: 'speed-30', type: 'speed', s: 600, limit: 30 },
    { id: 'stop-1', type: 'stop', s: 880 },
    { id: 'light-1', type: 'light', s: 1100, cycle: { green: 22, yellow: 3, red: 14, offset: 0 } },
    { id: 'speed-70', type: 'speed', s: 1250, limit: 70 },
    { id: 'speed-40', type: 'speed', s: 2300, limit: 40 },
    { id: 'light-2', type: 'light', s: 2500, cycle: { green: 20, yellow: 3, red: 15, offset: 11 } },
    { id: 'stop-2', type: 'stop', s: 2700 },
  ],

  // Named places. start/dest are where the trip begins and ends.
  places: {
    start: { s: 40, name: 'Central Terminal' },
    dest: { s: 2950, name: 'Lakeside Station' },
  },
};
