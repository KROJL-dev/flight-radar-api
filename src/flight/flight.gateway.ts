import {
  WebSocketGateway,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketServer,
  SubscribeMessage,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Coordinate, FlightService } from './flight.service';

import { UseGuards } from '@nestjs/common';
import { WsApiKeyGuard } from '../guards/ws-api-key.guard';

import { FLIGHT_GATEWAY_CONFIG as C } from './constants';

type SubscribePayload = {
  flightId: string;
  position: Coordinate;
  initialPos: { lat: number; lon: number };
};

@UseGuards(WsApiKeyGuard)
@WebSocketGateway({
  cors: C.CORS,
  namespace: C.NAMESPACE,
})
export class FlightGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private clientSubs: Map<string, Set<string>> = new Map();

  constructor(private readonly flightService: FlightService) {
    this.flightService.events.on('flightRemoved', (flightId: string) => {
      this.notifyFlightRemoved(flightId);
    });

    setInterval(() => this.emitPositions(), C.EMIT_INTERVAL_MS);
  }

  afterInit() {}

  notifyFlightRemoved(flightId: string) {
    for (const [socketId, flights] of this.clientSubs.entries()) {
      const client = (this.server as any).sockets.get(socketId);
      if (!client) continue;

      if (flights.has(flightId)) {
        client.emit(C.EVENTS.FLIGHT_REMOVED, { flightId });
        flights.delete(flightId);
      }
    }
  }

  handleConnection(client: Socket) {
    this.clientSubs.set(client.id, new Set());
  }

  handleDisconnect(client: Socket) {
    this.clientSubs.delete(client.id);
  }

  @SubscribeMessage(C.EVENTS.SUBSCRIBE)
  handleSubscribe(client: Socket, payload: SubscribePayload) {
    if (!payload?.flightId) {
      client.emit(C.EVENTS.ERROR, { message: C.ERRORS.FLIGHT_ID_REQUIRED });
      return;
    }

    const subs = this.clientSubs.get(client.id) || new Set();
    subs.add(payload.flightId);
    this.clientSubs.set(client.id, subs);

    if (!this.flightService.getFlightCurrent(payload.flightId)) {
      this.flightService.createFlight({
        id: payload.flightId,
        ...payload.initialPos,
        alt: C.DEFAULT_FLIGHT.ALT,
        heading: C.DEFAULT_FLIGHT.HEADING,
        speed: C.DEFAULT_FLIGHT.SPEED,
      });
    }

    const current = this.flightService.getFlightCurrent(payload.flightId);
    const route = this.flightService.getFlightRoute(payload.flightId);

    if (current) {
      client.emit(C.EVENTS.POSITION, {
        flightId: payload.flightId,
        position: current,
      });
    }

    client.emit(C.EVENTS.ROUTE, { flightId: payload.flightId, route });
  }

  @SubscribeMessage(C.EVENTS.UNSUBSCRIBE)
  handleUnsubscribe(client: Socket, payload: SubscribePayload) {
    const subs = this.clientSubs.get(client.id);
    if (!subs) return;

    subs.delete(payload.flightId);
    client.emit(C.EVENTS.UNSUBSCRIBED, { flightId: payload.flightId });
  }

  private emitPositions() {
    for (const [socketId, flights] of this.clientSubs.entries()) {
      const client = (this.server as any).sockets.get(socketId);
      if (!client) continue;

      for (const flightId of flights) {
        let flight = this.flightService.getFlightCurrent(flightId);

        if (!flight) continue;

        const isActive = !this.flightService.handleLost(flight);
        flight = { ...flight, active: isActive };

        this.flightService.checkFullLost(flight);

        if (!isActive) {
          const last = flight.history.at(-1);

          client.emit(C.EVENTS.POSITION, {
            flightId,
            position: { ...last, active: isActive },
          });
        } else {
          client.emit(C.EVENTS.POSITION, { flightId, position: flight });
        }
      }
    }
  }
}
