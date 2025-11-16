import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { interval, Subscription } from 'rxjs';

import { EventEmitter } from 'events';

export type Coordinate = { lat: number; lon: number };
export type Position = {
  lat: number;
  lon: number;
  alt: number;
  heading: number;
  speed: number;
  timestamp: number;
  active: boolean;
};

type FlightState = {
  id: string;
  lat: number;
  lon: number;
  alt: number;
  heading: number;
  speed: number;
  history: Position[];
  active: boolean;
  timestamp?: number;
  target?: Coordinate;
  path?: Coordinate[];
  pathIndex?: number;
  initialDistance?: number;

  paused?: boolean;

  desiredHeading?: number;
  headingSmoothed?: number;
  noiseSeed?: number;
};

@Injectable()
export class FlightService implements OnModuleDestroy {
  public events = new EventEmitter();
  private flights: Map<string, FlightState> = new Map();
  private tickSub?: Subscription;
  private tickMs = 1000;

  private readonly COMPLETION_RADIUS = 5000;
  private defaultTarget: Coordinate = { lat: 55.7558, lon: 37.6173 };

  private dangerZones = [
    { lat: 53.25357418317993, lon: 34.39744943660905, radius: 50000 },
    { lat: 53.77005921474047, lon: 36.095438824334224, radius: 70000 },
    { lat: 54.2, lon: 36.0, radius: 45000 },
  ];

  private lostZones = [
    { lat: 54.510635879333144, lon: 36.25980525245943, radius: 50000 }, //Калуга
    { lat: 57.61066041217554, lon: 39.84095401557063, radius: 30000 }, //Ярославль
    { lat: 54.2, lon: 36.0, radius: 45000 },
  ];

  constructor() {
    // this.createFlight({
    //   id: 'TEST-001',
    //   lat: 50.4501,
    //   lon: 30.5234,
    //   alt: 10000,
    //   heading: 90,
    //   speed: 250,
    // });

    this.tickSub = interval(this.tickMs).subscribe(() => this.tick());
  }

  onModuleDestroy() {
    this.tickSub?.unsubscribe();
  }

  createFlight(init: {
    id: string;
    lat: number;
    lon: number;
    alt: number;
    heading: number;
    speed: number;
    target?: Coordinate;
  }) {
    const { id, lat, lon, alt, heading, speed, target } = init;
    if (this.flights?.has(id)) return;

    const s: FlightState = {
      id,
      lat,
      lon,
      alt,
      heading,
      speed,
      history: [],
      target: target || this.defaultTarget,
      pathIndex: 0,
      active: true,
      paused: false,
      desiredHeading: heading,
      headingSmoothed: heading,
      noiseSeed: Math.random() * 1000,
    };

    s.path = this.planPath({ lat, lon }, s.target || this.defaultTarget);
    this.flights.set(id, s);
  }

  setTarget(id: string, target: Coordinate) {
    const s = this.flights.get(id);
    if (!s) return;
    s.target = target;
    s.path = this.planPath({ lat: s.lat, lon: s.lon }, target);
    s.pathIndex = 0;
    s.initialDistance = undefined;
  }

  pause(id: string) {
    const s = this.flights.get(id);
    if (s) s.paused = true;
  }

  resume(id: string) {
    const s = this.flights.get(id);
    if (s) s.paused = false;
  }

  handleLost(flight: FlightState) {
    return Boolean(
      this.lostZones.find((zone) => {
        const d = this.haversine(flight.lat, flight.lon, zone.lat, zone.lon);
        const safeDist = zone.radius + 20000;
        return d < safeDist;
      }),
    );
  }

  checkFullLost(flight: FlightState) {
    if (!flight.active) {
      const isTooLong =
        (flight.timestamp || 0) -
          flight.history[flight.history?.length - 1]?.timestamp >
        3000;
      if (isTooLong) {
        this.flights.delete(flight.id);
        this.events.emit('flightRemoved', flight.id);
      }
    }
  }
  listFlights() {
    return [...this.flights.keys()];
  }

  getFlightRoute(id: string): Position[] {
    return this.flights.get(id)?.history ?? [];
  }

  getFlightCurrent(id: string): FlightState | null {
    const s = this.flights.get(id);
    if (!s) return null;

    return {
      timestamp: Date.now(),
      ...s,
    };
  }

  private tick() {
    const tickSec = this.tickMs / 1000;

    for (const [id, s] of this.flights) {
      if (s.paused) continue;

      const target = s.target ?? this.defaultTarget;

      const distToTargetInit = this.haversine(
        s.lat,
        s.lon,
        target.lat,
        target.lon,
      );
      if (!s.initialDistance) s.initialDistance = distToTargetInit;

      if (!s.path || s.pathIndex == null || s.pathIndex >= s.path.length) {
        s.path = this.planPath({ lat: s.lat, lon: s.lon }, target);
        s.pathIndex = 0;
      }

      const waypoint = s.path[s.pathIndex];
      const distToWaypoint = this.haversine(
        s.lat,
        s.lon,
        waypoint.lat,
        waypoint.lon,
      );

      if (distToWaypoint < 1500 && s.pathIndex < s.path.length - 1) {
        s.pathIndex++;
      }

      let bearing = this.bearing(s.lat, s.lon, waypoint.lat, waypoint.lon);
      const noise = this.fractalNoise(Date.now() / 1000 + (s.noiseSeed || 0));
      const progress =
        1 - distToTargetInit / ((s.initialDistance || distToTargetInit) + 1);
      bearing += noise * ((1 - progress) * 10);
      bearing += Math.sin((Date.now() / 1000) * 0.3 + s.noiseSeed!) * 3;
      bearing += Math.sin((Date.now() / 1000) * 0.7 + s.noiseSeed!) * 2;
      if (Math.random() < 0.005) bearing += (Math.random() - 0.5) * 60;

      for (const zone of this.dangerZones) {
        const d = this.haversine(s.lat, s.lon, zone.lat, zone.lon);
        const safeDist = zone.radius + 20000;
        if (d < safeDist) {
          const fromZone = this.bearing(zone.lat, zone.lon, s.lat, s.lon);
          const dangerFactor = (safeDist - d) / safeDist;
          bearing = this.mixAngles(bearing, fromZone, 0.5 + dangerFactor * 0.5);
          bearing += dangerFactor * 20;
        }
      }

      const maxTurnRate = 20;
      const desired = (bearing + 360) % 360;
      const current = (s.heading + 360) % 360;
      const delta = this.smallestAngleDiff(current, desired);
      const applied = Math.max(
        -maxTurnRate * tickSec,
        Math.min(maxTurnRate * tickSec, delta),
      );
      const newHeading = (current + applied + 360) % 360;

      const distance = s.speed * tickSec;
      const [lat2, lon2] = this.moveFrom(s.lat, s.lon, newHeading, distance);

      s.lat = lat2;
      s.lon = lon2;
      s.heading = newHeading;

      const distToTarget = this.haversine(s.lat, s.lon, target.lat, target.lon);
      if (distToTarget <= this.COMPLETION_RADIUS) {
        console.log(`✈ Flight ${id} reached target!`);
        this.flights.delete(id);
        this.events.emit('flightRemoved', id);
        continue;
      }

      s.alt += (Math.random() - 0.5) * 5;
      if (Math.random() < 0.001) s.alt += (Math.random() - 0.5) * 200;

      if (!this.handleLost(s))
        s.history.push({
          lat: s.lat,
          lon: s.lon,
          alt: s.alt,
          heading: s.heading,
          speed: s.speed,
          timestamp: Date.now(),
          active: s.active,
        });

      if (s.history.length > 20000) s.history.shift();
    }
  }

  private planPath(start: Coordinate, target: Coordinate): Coordinate[] {
    const nodes: Coordinate[] = [];
    nodes.push(start);

    for (const zone of this.dangerZones) {
      const pts = this.sampleCircle(
        zone.lat,
        zone.lon,
        zone.radius,
        Math.max(6, Math.round(zone.radius / 15000)),
      );
      nodes.push(...pts);
    }
    nodes.push(target);

    const n = nodes.length;
    const adj: number[][] = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = nodes[i];
        const b = nodes[j];
        if (!this.segmentIntersectsZones(a, b)) {
          adj[i].push(j);
          adj[j].push(i);
        }
      }
    }

    const idxPath = this.aStarGraph(nodes, adj, 0, n - 1);
    if (!idxPath) {
      return [start, target];
    }
    return idxPath.map((idx) => nodes[idx]);
  }

  private sampleCircle(
    lat: number,
    lon: number,
    radius: number,
    k: number,
  ): Coordinate[] {
    const out: Coordinate[] = [];
    for (let i = 0; i < k; i++) {
      const ang = (i / k) * Math.PI * 2;
      const [plat, plon] = this.moveFrom(
        lat,
        lon,
        (ang * 180) / Math.PI,
        radius + 2000,
      );
      out.push({ lat: plat, lon: plon });
    }
    return out;
  }

  private segmentIntersectsZones(a: Coordinate, b: Coordinate): boolean {
    for (const z of this.dangerZones) {
      const d = this.distancePointToSegmentMeters(z, a, b);

      if (d < z.radius * 0.9) return true;
    }
    return false;
  }

  private distancePointToSegmentMeters(
    z: Coordinate,
    a: Coordinate,
    b: Coordinate,
  ): number {
    const ax = this.lonToX(a.lon);
    const ay = this.latToY(a.lat);
    const bx = this.lonToX(b.lon);
    const by = this.latToY(b.lat);
    const zx = this.lonToX(z.lon);
    const zy = this.latToY(z.lat);

    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return this.haversine(a.lat, a.lon, z.lat, z.lon);
    let t = ((zx - ax) * dx + (zy - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const projx = ax + t * dx;
    const projy = ay + t * dy;

    return this.xyDistanceMeters(projx, projy, zx, zy);
  }

  private lonToX(lon: number) {
    return (lon / 360) * 40075000;
  }
  private latToY(lat: number) {
    return (lat / 360) * 40075000;
  }
  private xyDistanceMeters(x1: number, y1: number, x2: number, y2: number) {
    return Math.hypot(x1 - x2, y1 - y2);
  }

  private aStarGraph(
    nodes: Coordinate[],
    adj: number[][],
    startIdx: number,
    goalIdx: number,
  ): number[] | null {
    const n = nodes.length;
    const open = new Set<number>();
    const cameFrom = new Map<number, number>();
    const gScore: number[] = new Array(n).fill(
      Number.POSITIVE_INFINITY,
    ) as number[];
    const fScore: number[] = new Array(n).fill(
      Number.POSITIVE_INFINITY,
    ) as number[];

    gScore[startIdx] = 0;
    fScore[startIdx] = this.haversine(
      nodes[startIdx].lat,
      nodes[startIdx].lon,
      nodes[goalIdx].lat,
      nodes[goalIdx].lon,
    );
    open.add(startIdx);

    while (open.size > 0) {
      let current = -1;

      let bestF = Number.POSITIVE_INFINITY;
      for (const idx of open) {
        if (fScore[idx] < bestF) {
          bestF = fScore[idx];
          current = idx;
        }
      }
      if (current === goalIdx) {
        // reconstruct
        const path: number[] = [];
        let cur = current;
        while (cameFrom.has(cur)) {
          path.push(cur);
          cur = cameFrom.get(cur)!;
        }
        path.push(startIdx);
        return path.reverse();
      }
      open.delete(current);
      if (!adj[current]) return null;
      for (const nb of adj[current]) {
        const tentativeG =
          gScore[current] +
          this.haversine(
            nodes[current].lat,
            nodes[current].lon,
            nodes[nb].lat,
            nodes[nb].lon,
          );
        if (tentativeG < gScore[nb]) {
          cameFrom.set(nb, current);
          gScore[nb] = tentativeG;
          fScore[nb] =
            tentativeG +
            this.haversine(
              nodes[nb].lat,
              nodes[nb].lon,
              nodes[goalIdx].lat,
              nodes[goalIdx].lon,
            );
          open.add(nb);
        }
      }
    }
    return null;
  }

  private bearing(lat1: number, lon1: number, lat2: number, lon2: number) {
    const dLon = this.deg2rad(lon2 - lon1);
    const la1 = this.deg2rad(lat1);
    const la2 = this.deg2rad(lat2);
    const y = Math.sin(dLon) * Math.cos(la2);
    const x =
      Math.cos(la1) * Math.sin(la2) -
      Math.sin(la1) * Math.cos(la2) * Math.cos(dLon);
    return (this.rad2deg(Math.atan2(y, x)) + 360) % 360;
  }

  private haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
    const R = 6371000;
    const dLat = this.deg2rad(lat2 - lat1);
    const dLon = this.deg2rad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(this.deg2rad(lat1)) *
        Math.cos(this.deg2rad(lat2)) *
        Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  private moveFrom(
    latDeg: number,
    lonDeg: number,
    bearingDeg: number,
    distanceMeters: number,
  ): [number, number] {
    const R = 6371000;
    const bearing = this.deg2rad(bearingDeg);
    const lat1 = this.deg2rad(latDeg);
    const lon1 = this.deg2rad(lonDeg);
    const dDivR = distanceMeters / R;

    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(dDivR) +
        Math.cos(lat1) * Math.sin(dDivR) * Math.cos(bearing),
    );

    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(dDivR) * Math.cos(lat1),
        Math.cos(dDivR) - Math.sin(lat1) * Math.sin(lat2),
      );

    return [this.rad2deg(lat2), this.rad2deg(lon2)];
  }

  private smallestAngleDiff(a: number, b: number) {
    const diff = ((b - a + 540) % 360) - 180;
    return diff;
  }

  private mixAngles(aDeg: number, bDeg: number, t: number) {
    const a = this.deg2rad(aDeg),
      b = this.deg2rad(bDeg);
    const ax = Math.cos(a),
      ay = Math.sin(a);
    const bx = Math.cos(b),
      by = Math.sin(b);
    const rx = ax * (1 - t) + bx * t;
    const ry = ay * (1 - t) + by * t;
    return (this.rad2deg(Math.atan2(ry, rx)) + 360) % 360;
  }

  private deg2rad(d: number) {
    return (d * Math.PI) / 180;
  }
  private rad2deg(r: number) {
    return (r * 180) / Math.PI;
  }

  private valueNoise1D(x: number) {
    const xi = Math.floor(x);
    const xf = x - xi;
    const r1 = this.randHash(xi);
    const r2 = this.randHash(xi + 1);
    const t = this.smoothstep(xf);
    return r1 * (1 - t) + r2 * t;
  }

  private fractalNoise(x: number) {
    let amp = 1,
      freq = 1,
      sum = 0,
      norm = 0;
    for (let o = 0; o < 4; o++) {
      sum += this.valueNoise1D(x * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }

    return (sum / norm) * 2 - 1;
  }

  private randHash(n: number) {
    const x = Math.sin(n * 127.1) * 43758.5453123;
    return x - Math.floor(x);
  }

  private smoothstep(t: number) {
    return t * t * (3 - 2 * t);
  }
}
