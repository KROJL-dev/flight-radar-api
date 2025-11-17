import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';

@Injectable()
export class WsApiKeyGuard implements CanActivate {
  private authorizedClients = new Set<string>();

  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const client: Socket = context.switchToWs().getClient();

    const auth = client.handshake.auth as Record<string, unknown> | undefined;
    const query = client.handshake.query as Record<string, unknown> | undefined;
    const apiKey: string | undefined =
      (typeof auth?.apiKey === 'string' ? auth.apiKey : undefined) ||
      (typeof query?.apiKey === 'string' ? query.apiKey : undefined);

    if (this.authorizedClients.has(client.id)) {
      return true;
    }

    try {
      this.authService.verifyKey(apiKey!);

      this.authorizedClients.add(client.id);

      client.on('disconnect', () => {
        this.authorizedClients.delete(client.id);
      });

      return true;
    } catch (err) {
      const e = new UnauthorizedException('Invalid API key');
      client.emit('notAllowed', e);
      throw e;
    }
  }
}
