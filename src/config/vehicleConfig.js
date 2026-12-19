// =====================================================================================
//  VEHICLE TUNING  -  every number that changes how the bus feels lives in this file.
//
//  Units: metres, kilograms, seconds, Newtons, radians (rpm for engine speed).
//  Tip: change ONE value at a time, restart the page, drive a lap, see how it feels.
//  "Feel" notes next to each value tell you what happens if you raise it (↑) or lower it (↓).
// =====================================================================================

export const VEHICLE = {
  // ---------------------------------------------------------------------------------
  // CHASSIS - size and weight
  // ---------------------------------------------------------------------------------
  chassis: {
    massEmpty: 11000, // kg, bus with driver only. ↑ = heavier, slower to start/stop/turn.
    massPerPassenger: 75, // kg added per passenger (the trip's passenger count changes the bus mass!)
    wheelbase: 5.9, // m between front and rear axle. ↑ = more stable, wider turning circle.
    cgFromFrontAxle: 3.1, // m. Centre of gravity position. Bigger = CG further back (rear-engine bus).
    cgHeight: 1.3, // m above the road. ↑ = tips/rolls more in corners and pitches more under braking.
    trackWidth: 2.0, // m between left and right wheels (used for roll stiffness).
    yawRadiusOfGyration: 3.0, // m. How "spread out" the mass is. ↑ = bus is lazier to start and stop rotating.
    wheelRadius: 0.5, // m

    // Body box (for collisions and for the placeholder 3D model)
    bodyLength: 12.0,
    bodyWidth: 2.55,
    bodyHeight: 3.2,
    bodyCenterOffset: -0.2, // m, body centre relative to the CG along the forward axis
  },

  // ---------------------------------------------------------------------------------
  // ENGINE - a diesel-ish torque curve. Torque is in Newton-metres at the crankshaft.
  // ---------------------------------------------------------------------------------
  engine: {
    idleRpm: 650,
    maxRpm: 2300,
    // [rpm, torque Nm]. Peak ~830 Nm in the middle (tuned so a full bus accelerates SLOWLY, max ~1.8 m/s²). ↑ all torques = quicker acceleration.
    // The curve falls to 0 at maxRpm, which acts as a rev limiter.
    torqueCurve: [
      [500, 500],
      [800, 720],
      [1000, 830],
      [1300, 830],
      [1600, 790],
      [1900, 700],
      [2100, 560],
      [2300, 0],
    ],
    throttleCurve: 1.35, // pedal^this. ↑ = gentler response near the top of the pedal (easier to feather).
    rpmResponse: 7, // 1/s. How fast the engine rpm follows (engine "inertia"). Used for engine sound later.
    engineBrakeTorque: 380, // Nm at max rpm when you lift off the pedal. ↑ = bus slows more when coasting.
    governorSpeed: 27.8, // m/s (= 100 km/h). Top speed limiter.
    reverseMaxSpeed: 3.5, // m/s
  },

  // ---------------------------------------------------------------------------------
  // GEARBOX - simple automatic
  // ---------------------------------------------------------------------------------
  gearbox: {
    ratios: [3.8, 2.3, 1.55, 1.1, 0.85, 0.7], // gears 1..6. Higher number = more pulling power, lower top speed.
    reverseRatio: 3.8,
    finalDrive: 4.6, // multiplies every gear. ↑ = quicker acceleration, engine revs higher at speed.
    efficiency: 0.9, // power lost in the drivetrain
    launchRpm: 1300, // engine rpm when launching from standstill with full throttle (clutch slip)

    // Shift points (engine rpm computed from wheel speed). They scale with how hard you press the pedal.
    upshiftRpmLow: 1500, // light throttle -> shifts up early (calm, economical)
    upshiftRpmHigh: 2000, // full throttle -> holds gears longer
    downshiftRpmLow: 800,
    downshiftRpmHigh: 1000,
    shiftTime: 0.4, // s of reduced torque during a shift
    minShiftInterval: 1.0, // s. Prevents "gear hunting".
  },

  // ---------------------------------------------------------------------------------
  // STEERING
  // ---------------------------------------------------------------------------------
  steering: {
    maxAngleLow: 0.55, // rad (~31°) front wheel angle at walking speed. ↓ = bigger turning circle.
    maxAngleHigh: 0.075, // rad (~4.3°) at high speed. ↑ = twitchier on the highway.
    lowSpeed: 3, // m/s: below this you get the full lock
    highSpeed: 25, // m/s: above this you get only maxAngleHigh
    steerRate: 0.9, // rad/s. How fast the wheels can turn. ↓ = heavier, slower steering.
  },

  // ---------------------------------------------------------------------------------
  // TIRES
  // ---------------------------------------------------------------------------------
  tires: {
    // Cornering stiffness (N per radian of slip). Rear is higher because buses have dual rear tires.
    // Front < rear -> the bus UNDERSTEERS (pushes wide when you overdo it), which is stable and bus-like.
    corneringStiffnessFront: 380000,
    corneringStiffnessRear: 620000,
    // Grip limit. Max cornering/braking acceleration ~ grip * 9.81 m/s².
    surfaces: {
      road: { grip: 0.85, rollingResistance: 0.012 },
      grass: { grip: 0.55, rollingResistance: 0.08 }, // slow and slippery - leaving the road is bad
    },
    lowSpeedBlendStart: 1.5, // m/s. Below this the bus uses a simple "kinematic" steering model
    lowSpeedBlendEnd: 4.5, // m/s. Above this it uses the full tire model. (Avoids numerical jitter.)
  },

  // ---------------------------------------------------------------------------------
  // SUSPENSION - this is what gives body roll (leaning in corners) and pitch (nose dive on braking)
  // ---------------------------------------------------------------------------------
  suspension: {
    springStiffness: 120000, // N/m per wheel. ↑ = stiffer, less lean. ↓ = softer, floaty.
    damping: 14000, // N·s/m per wheel. ↑ = lean settles quickly. ↓ = bouncy, wobbles after a corner.
    rollMomentArm: 0.85, // m. (CG height minus roll-centre height). ↑ = more body roll.
    pitchMomentArm: 1.0, // m. ↑ = more nose-dive / squat.
    rollRadiusOfGyration: 1.3, // m
    pitchRadiusOfGyration: 2.8, // m
    maxRoll: 0.12, // rad safety clamp
    maxPitch: 0.06, // rad safety clamp
    // The real physical lean is small (1-3°). These multiply it for the 3D model/camera so you can SEE it.
    rollVisualScale: 2.2,
    pitchVisualScale: 2.5,
  },

  // ---------------------------------------------------------------------------------
  // BRAKES & RESISTANCE
  // ---------------------------------------------------------------------------------
  brakes: {
    maxForce: 110000, // N at full pedal (also limited by tire grip). ↑ = stronger brakes.
    pedalCurve: 1.7, // pedal^this. ↑ = progressive: light pedal = very gentle braking.
  },
  aero: {
    dragCoefficient: 0.65,
    frontalArea: 7.5, // m²
    airDensity: 1.2, // kg/m³
  },

  // ---------------------------------------------------------------------------------
  // FUEL - how much diesel the bus holds and how fast it burns it (see src/vehicle/fuel.js)
  // Flow (litres/hour) = idle + load × pedal × (rpm / max rpm).  Lifting off the gas while rolling
  // cuts most of the fuel, so smooth, anticipating driving uses visibly less diesel.
  // ---------------------------------------------------------------------------------
  fuel: {
    tankCapacity: 200, // litres. A full tank is far more than one city trip needs (long routes come later).
    idleLitresPerHour: 4, // engine running, bus standing still. ↑ = waiting at lights costs more.
    loadLitresPerHour: 45, // extra at full pedal and max rpm. ↑ = thirstier bus.
    coastingFactor: 0.15, // fraction of idle fuel burnt while rolling with the pedal released (fuel cut-off). ↓ = coasting is cheaper.
  },

  // ---------------------------------------------------------------------------------
  // PHYSICS SOLVER
  // ---------------------------------------------------------------------------------
  solver: {
    substeps: 2, // physics steps per 1/60 s frame. ↑ = more accurate, more CPU.
    comfortFilterLambda: 4, // 1/s. Smooths the "felt" acceleration used by scoring (passengers don't feel spikes).
  },
};
