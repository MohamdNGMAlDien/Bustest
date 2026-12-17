// =====================================================================================
//  SCORING TUNING
//  Every category starts at 100 and loses points for bad driving. The final score is a
//  weighted mix of the four categories. All formulas are in src/scoring/scoreCalculator.js
// =====================================================================================

export const SCORING = {
  // How much each category is worth in the final 0-100 score (must add up to 100).
  weights: { comfort: 30, safety: 30, rules: 20, punctuality: 20 },

  // The simulation records one "SAMPLE" event this often (seconds) - the server can replay them later.
  sampleInterval: 0.1,

  // COMFORT: passengers feel acceleration. Penalty = (how far over the threshold) × rate × seconds.
  comfort: {
    lateralThreshold: 1.8, // m/s² sideways. A smooth bus turn is ~1.0-1.5.
    lateralRate: 4.0,
    brakeThreshold: 2.2, // m/s² braking. (Gentle stop ~1.2, emergency stop ~6)
    brakeRate: 5.0,
    accelThreshold: 1.3, // m/s² speeding up.
    accelRate: 5.0,
  },

  // SAFETY
  safety: {
    collisionBase: 8, // points per collision
    collisionPerMps: 1.5, // extra points per m/s of impact speed
    collisionMax: 30, // cap per collision
    offroadPerSecond: 5, // points per second spent with the bus outside the road edge
    offroadEntry: 3, // extra points each time you leave the road
  },

  // TRAFFIC RULES
  rules: {
    speedTolerance: 0.05, // 5% over the limit is forgiven
    speedingRate: 1.2, // points per (m/s over the limit) per second
    redLight: 25, // points for crossing a stop line on red
    stopSign: 15, // points for not coming to a halt at a stop sign
    wrongLanePerSecond: 4, // driving on the wrong side of the road
    missedStop: 20, // overshooting the destination bay
    stopSignStopSpeed: 0.8, // m/s. Below this counts as "stopped"
  },

  // PUNCTUALITY: full points inside the window, fading to zero outside it.
  punctuality: {
    windowEarly: 0.1, // arriving up to 10% earlier than the target time is still full marks
    windowLate: 0.1, // ... and up to 10% later
    earlyFalloff: 0.35, // being this much (as a fraction of target time) too early = 0 points
    lateFalloff: 0.5, // ... too late = 0 points
  },

  // Star rating from the final score [minScore, stars, title]
  ratings: [
    [90, 5, 'Professional driver'],
    [75, 4, 'Reliable driver'],
    [60, 3, 'Getting there'],
    [40, 2, 'Needs practice'],
    [0, 1, 'Passengers are worried'],
  ],
};
