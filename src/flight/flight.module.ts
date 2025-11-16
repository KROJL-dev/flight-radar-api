import { Module } from '@nestjs/common';
import { FlightService } from './flight.service';
import { FlightGateway } from './flight.gateway';

@Module({
  providers: [FlightService, FlightGateway],
  exports: [FlightService],
})
export class FlightModule {}
