// =====================================================================================
//  ECONOMY TUNING  -  money, fares, bonuses and costs.
//
//  POINTS and CASH are two different things (see the design document):
//    * Points / reputation measure HOW WELL you drove (src/config/scoringConfig.js).
//    * Cash is income minus running costs, and is spent on fuel, repairs, buses and upgrades.
//
//  Trip profit =  fare  -  office share  +  performance bonuses  -  costs you pay yourself
//  Everything is computed by src/economy/earnings.js from the trip's recorded events,
//  so a server can recompute it later exactly like it recomputes the score.
// =====================================================================================

export const ECONOMY = {
  currencySymbol: '$',
  startingCash: 0,

  // What the passengers pay for the trip.
  fare: {
    base: 40, // flat part of every trip
    perKm: 55, // × route length in km
    perPassenger: 2, // × passengers on board
    missedStopFactor: 0.6, // × the fare when you overshoot the destination bay (passengers walk back)
  },

  // Performance bonuses. A category pays 0 at/below `from` points and `max` at 100 points (linear between).
  // They are only paid when you actually reach the destination bay.
  bonuses: {
    comfort: { max: 60, from: 50 },
    safety: { max: 60, from: 60 },
    rules: { max: 40, from: 60 },
    punctuality: { max: 50, from: 50 },
    cleanTrip: 30, // extra: safety AND traffic rules both at 100
  },

  // Costs.
  costs: {
    fuelPricePerLitre: 18,
    wearPerKm: 8, // routine tyres / engine wear
    repair: { base: 25, perMps: 12, max: 250 }, // per collision: base + perMps × impact speed (m/s), capped
  },

  // Who pays what. The port-office contract is how every new driver starts (the "safety net" contract).
  // The owner contract is for the day you buy your own bus: higher profit, but you pay your own fuel and wear.
  contracts: {
    office: {
      label: 'Port office contract',
      officeShare: 0.2, // fraction of the fare the office keeps (bonuses are all yours)
      coversFuel: true,
      coversWear: true,
      coversRepairs: false, // crash damage is on you - it makes safe driving worth money
    },
    owner: {
      label: 'Independent owner',
      officeShare: 0,
      coversFuel: false,
      coversWear: false,
      coversRepairs: false,
    },
  },
};
