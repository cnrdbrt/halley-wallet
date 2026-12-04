import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { ApiException } from './api-exception';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Http');

  catch(err: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (err instanceof ApiException) return res.status(err.getStatus()).json(err.getResponse());
    if (err instanceof HttpException) {
      const status = err.getStatus();
      const code = status === 404 ? 'NOT_FOUND' : status === 401 ? 'UNAUTHENTICATED' : status === 413 ? 'TOO_LARGE' : 'HTTP_' + status;
      return res.status(status).json({ error: { code, message: err.message } });
    }
    // Never echo internals (or request bodies) to clients or logs.
    this.log.error(err instanceof Error ? err.stack : String(err));
    return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
  }
}
