import { Module } from '@nestjs/common';
import { FlightService } from './flight.service';
import { FlightGateway } from './flight.gateway';
import { AuthModule } from '../auth/auth.module'; // <--- импортируем

@Module({
  imports: [AuthModule],
  providers: [FlightService, FlightGateway],
  exports: [FlightService],
})
export class FlightModule {}
