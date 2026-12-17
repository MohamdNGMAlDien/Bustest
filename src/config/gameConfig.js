// Game-level settings: simulation rate, trip rules, AI traffic, input feel, camera feel.

export const SIM = {
  fixedDt: 1 / 60, // physics step (seconds). Keep fixed so results are repeatable.
  maxFrameDt: 0.25, // if the phone stalls, never simulate more than this at once
};

export const TRIP = {
  targetAvgSpeedKmh: 32, // target trip time = distance / this speed. ↓ = more relaxed schedule.
  passengersMin: 18,
  passengersMax: 42,
  departSpeed: 0.5, // m/s. The trip clock starts when you first move faster than this.
  noseOffset: 5.8, // m. Distance from bus centre to the front bumper (used for stop lines).
  arrivalBay: {
    halfLength: 8, // m. The bus centre must be within this distance of the bay marker
    maxSpeed: 0.4, // m/s. ...and (nearly) stopped
    holdTime: 0.8, // s. ...for this long
    minLateral: 0.3, // m. ...on the right-hand side of the road
  },
  missedStopDistance: 30, // m past the bay = you missed it, trip ends with a penalty
};

export const TRAFFIC = {
  count: 9, // AI cars on the whole loop. Low on purpose for mobile.
  carLength: 4.4,
  carWidth: 1.8,
  carMass: 1500,
  spawnClearRadius: 120, // m around the start where no car is spawned
  minSpacing: 45, // m between cars in the same lane
  speedFactorMin: 0.8, // each car drives at 80-100% of the speed limit
  speedFactorMax: 1.0,
  maxLateralAccel: 2.0, // cars slow down for tight curves
  lookahead: 90, // m
  // Intelligent Driver Model (how cars follow each other)
  idm: { maxAccel: 1.5, comfortDecel: 2.0, timeGap: 1.4, minGap: 3.0, delta: 4 },
  colors: [0xd94b4b, 0x4b8fd9, 0x59b36a, 0xe0b84a, 0xb86bd9, 0xeeeeee, 0x333a44],
};

export const COLLISION = {
  cooldown: 2.0, // s between scored collisions with the same car
  restitution: 0.1,
  stunTime: 2.5, // s a hit car stays stopped
  minRelSpeed: 0.3, // m/s below this is just a touch and is ignored for scoring
};

export const INPUT = {
  // Keyboard
  steerKeyRate: 2.0, // steering wheel turns this fast (per second, 1 = full lock) when a key is held
  steerKeyReturnRate: 3.5, // ... and returns to centre this fast
  // Touch wheel smoothing (1/s). ↑ = snappier, ↓ = softer.
  steerTouchSmoothing: 14,
  // Pedals ramp up/down at this speed (1 = fully pressed in 1/rate seconds). Makes jerky taps smooth.
  throttleRise: 2.2,
  throttleFall: 5.0,
  brakeRise: 2.6,
  brakeFall: 6.0,
  wheelMaxDegrees: 135, // touch wheel rotation for full lock
  tiltMaxDegrees: 30, // phone tilt for full lock
};

export const CAMERA = {
  driver: {
    eye: { x: 0.62, y: 2.15, z: 4.75 }, // driver's eye in bus space (x is to the LEFT)
    fov: 68,
    lookAtSteer: 0.35, // camera turns a bit towards the steering direction
    swayFromAccel: 0.012, // head moves sideways with lateral acceleration (m per m/s²)
    bobAmplitude: 0.006, // engine-vibration head bob (m)
  },
  chase: {
    distance: 13, // m behind the bus
    height: 5.2, // m above the road
    distancePerSpeed: 0.12, // pulls back a little at speed
    heightPerSpeed: 0.02,
    lookAhead: 8, // m in front of the bus that the camera looks at
    followLambda: 3.2, // 1/s. ↓ = lazier, more cinematic lag
    fovBase: 62,
    fovPerSpeed: 0.45, // degrees of extra FOV per m/s
    rollFromAccel: 0.0025, // camera tilt in corners (rad per m/s²)
  },
};
