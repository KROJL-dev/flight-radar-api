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

type SubscribePayload = {
  flightId: string;
  position: Coordinate;
  initialPos: { lat: number; lon: number };
};

@WebSocketGateway({
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  namespace: '/flights',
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

    setInterval(() => this.emitPositions(), 1000);
  }

  afterInit() {}

  notifyFlightRemoved(flightId: string) {
    for (const [socketId, flights] of this.clientSubs.entries()) {
      const client = (this.server as any).sockets.get(socketId);
      if (!client) continue;

      if (flights.has(flightId)) {
        client.emit('flightRemoved', { flightId });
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

  @SubscribeMessage('subscribe')
  handleSubscribe(client: Socket, payload: SubscribePayload) {
    if (!payload?.flightId) {
      client.emit('error', { message: 'flightId required' });
      return;
    }
    const subs = this.clientSubs.get(client.id) || new Set();
    subs.add(payload.flightId);
    this.clientSubs.set(client.id, subs);

    if (!this.flightService.getFlightCurrent(payload.flightId)) {
      this.flightService.createFlight({
        id: payload.flightId,
        ...payload.initialPos,
        alt: 10000,
        heading: 90,
        speed: 10230,
      });
    }

    const current = this.flightService.getFlightCurrent(payload.flightId);

    const route = this.flightService.getFlightRoute(payload.flightId);

    if (current)
      client.emit('position', {
        flightId: payload.flightId,
        position: current,
      });
    client.emit('route', { flightId: payload.flightId, route });
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(client: Socket, payload: SubscribePayload) {
    const subs = this.clientSubs.get(client.id);
    if (!subs) return;
    subs.delete(payload.flightId);
    client.emit('unsubscribed', { flightId: payload.flightId });
  }

  private emitPositions() {
    for (const [socketId, flights] of this.clientSubs.entries()) {
      const client = (this.server as any).sockets.get(socketId);
      if (!client) continue;

      for (const flightId of flights) {
        console.log('flightId', flightId);
        let flight = this.flightService.getFlightCurrent(flightId);

        if (flight) {
          const isActive = !this.flightService.handleLost(flight);

          flight = { ...flight, active: isActive };
          this.flightService.checkFullLost(flight);
          if (!isActive) {
            const lastInHistory = flight.history[flight.history?.length - 1];
            // console.log('lastInHistory', lastInHistory);
            client.emit('position', {
              flightId,
              position: { ...lastInHistory, active: isActive },
            });
          } else client.emit('position', { flightId, position: flight });
        }
      }
    }
  }
}
