// The list of routes the player can pick from the menu.
// A route is just a road (data) plus its start and destination places. Two routes may share
// the same road: here the short route reuses the City Loop but ends at a different place.
// To add a route: append an entry below (or write a new road file like trackLoop.js and use it).

import { Road } from './road.js';
import { TRACK_LOOP } from './trackLoop.js';
import { TRIP } from '../config/gameConfig.js';

export const ROUTES = [
  {
    id: 'city-full',
    name: 'Central Terminal → Lakeside Station',
    blurb: 'Town, a highway stretch, then back into the city.',
    road: TRACK_LOOP,
  },
  {
    id: 'city-short',
    name: 'Central Terminal → Market Square',
    blurb: 'A short hop through town: a stop sign and a traffic light.',
    road: { ...TRACK_LOOP, places: { ...TRACK_LOOP.places, dest: { s: 1200, name: 'Market Square' } } },
  },
];

export const DEFAULT_ROUTE_ID = ROUTES[0].id;

/** The route with this id, or the default one if the id is unknown (for example an old save). */
export function getRoute(id) {
  return ROUTES.find((r) => r.id === id) || ROUTES[0];
}

/** What the menu shows for each route: length and target time, worked out from the road itself. */
export function routeSummaries() {
  return ROUTES.map((r) => {
    const road = new Road(r.road);
    const distance = road.forwardDistance(road.places.start.s, road.places.dest.s);
    return { id: r.id, name: r.name, blurb: r.blurb, km: distance / 1000, targetSeconds: distance / (TRIP.targetAvgSpeedKmh / 3.6) };
  });
}
