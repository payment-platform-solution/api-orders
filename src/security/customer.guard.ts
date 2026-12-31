import {
  createParamDecorator,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

interface CustomerRequest {
  headers: { authorization?: string };
  customerId?: string;
}

/** Exige "Authorization: Bearer <jwt HS256>". O cliente é a claim "sub". */
@Injectable()
export class CustomerGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CustomerRequest>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();

    let claims: { sub?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }

    if (typeof claims.sub !== 'string' || !claims.sub) throw new UnauthorizedException();
    request.customerId = claims.sub;
    return true;
  }
}

/** Id do cliente autenticado. Use com o CustomerGuard. */
export const CustomerId = createParamDecorator((_: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest<CustomerRequest>().customerId;
});
