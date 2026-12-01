
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { PrismaService } from '../../prisma/prisma.service.js';

type AuthenticatedRequest = {
  headers: { authorization?: string | string[] };
  user?: { sub: string; email: string };
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;

    const match =
      typeof header === 'string'
        ? /^Bearer (\S+)$/.exec(header)
        : null;

    if (!match) {
      throw new UnauthorizedException('Token de acceso requerido.');
    }

    let payload: Record<string, unknown>;

    try {
      payload = await this.jwtService.verifyAsync<Record<string, unknown>>(
        match[1],
      );
    } catch {
      throw new UnauthorizedException('Token inválido o vencido.');
    }

    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      !/^[1-9]\d*$/.test(payload.sub) ||
      typeof payload.email !== 'string'
    ) {
      throw new UnauthorizedException('Token inválido.');
    }

    const user = await this.prisma.users.findUnique({
      where: { id: BigInt(payload.sub) },
      select: { id: true, email: true },
    });

    if (!user) {
      throw new UnauthorizedException(
        'El usuario ya no existe en el sistema.',
      );
    }

    request.user = {
      sub: user.id.toString(),
      email: user.email,
    };

    return true;
  }
}
