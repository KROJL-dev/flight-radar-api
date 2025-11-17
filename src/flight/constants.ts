import { Coordinate } from './flight.service';

export const FLIGHT_GATEWAY_CONFIG = {
  NAMESPACE: '/flights',

  CORS: {
    ORIGIN: '*',
    METHODS: ['GET', 'POST'],
  },

  EMIT_INTERVAL_MS: 1000,

  DEFAULT_FLIGHT: {
    ALT: 10000,
    HEADING: 90,
    SPEED: 10230,
  },

  EVENTS: {
    SUBSCRIBE: 'subscribe',
    UNSUBSCRIBE: 'unsubscribe',
    POSITION: 'position',
    ROUTE: 'route',
    FLIGHT_REMOVED: 'flightRemoved',
    UNSUBSCRIBED: 'unsubscribed',
    ERROR: 'error',
  },

  ERRORS: {
    FLIGHT_ID_REQUIRED: 'flightId required',
  },
} as const;

export const FLIGHT_CONFIG = {
  TICK_MS: 1000,

  COMPLETION_RADIUS: 5000,

  DEFAULT_TARGET: { lat: 55.7558, lon: 37.6173 },

  DANGER_ZONES: [
    { lat: 53.25357418317993, lon: 34.39744943660905, radius: 50000 },
    { lat: 53.77005921474047, lon: 36.095438824334224, radius: 70000 },
    { lat: 54.2, lon: 36.0, radius: 45000 },
  ],

  LOST_ZONES: [
    { lat: 54.510635879333144, lon: 36.25980525245943, radius: 50000 },
    { lat: 57.61066041217554, lon: 39.84095401557063, radius: 30000 },
    { lat: 54.2, lon: 36.0, radius: 45000 },
  ],

  PATH_SAMPLES: {
    MIN: 6,
    STEP: 15000,
    EXTRA_RADIUS: 2000,
  },

  TURN: {
    MAX_TURN_RATE: 20, // deg/sec
  },

  ALTITUDE: {
    NOISE_SMALL: 5,
    NOISE_BIG_PROBABILITY: 0.001,
    NOISE_BIG_AMOUNT: 200,
  },

  HISTORY: {
    MAX_LENGTH: 20000,
  },

  BOUNDS: {
    ZONE_EXTRA_SAFE_DISTANCE: 20000,
    WAYPOINT_THRESHOLD: 1500,
  },

  LOST: {
    FULL_LOST_GRACE_MS: 3000,
  },
} as const;

export const TICK_MS = 1000;

export const COMPLETION_RADIUS = 5000;

export const DEFAULT_TARGET: Coordinate = {
  lat: 55.7558,
  lon: 37.6173,
};

export const DANGER_ZONE_EXTRA_SAFE_DISTANCE = 20000;
export const LOST_ZONE_EXTRA_SAFE_DISTANCE = 20000;

export const INITIAL_NOISE_SEED_MAX = 1000;
export const PATH_SAFETY_FACTOR = 0.9;

export const WAYPOINT_SWITCH_DISTANCE = 1500;

export const ALTITUDE_RANDOM_STEP = 5;
export const ALTITUDE_BIG_JUMP_CHANCE = 0.001;
export const ALTITUDE_BIG_JUMP_AMOUNT = 200;

export const TURN_RATE_MAX = 20;

export const NOISE_PROGRESS_FACTOR = 10;
export const RANDOM_HEADING_JUMP_CHANCE = 0.005;
export const RANDOM_HEADING_JUMP_SPREAD = 60;

export const HISTORY_LIMIT = 20000;

export const FLIGHT_REMOVE_DELAY = 3000;

export const FLIGHT_SPEED_DEFAULT = 10230;
export const FLIGHT_HEADING_DEFAULT = 90;
export const FLIGHT_ALT_DEFAULT = 10000;

export const DANGER_ZONES = [
  { lat: 53.25357418317993, lon: 34.39744943660905, radius: 50000 },
  { lat: 53.77005921474047, lon: 36.095438824334224, radius: 70000 },
  { lat: 54.2, lon: 36.0, radius: 45000 },
];

export const LOST_ZONES = [
  { lat: 54.510635879333144, lon: 36.25980525245943, radius: 50000 },
  { lat: 57.61066041217554, lon: 39.84095401557063, radius: 30000 },
  { lat: 54.2, lon: 36.0, radius: 45000 },
];
