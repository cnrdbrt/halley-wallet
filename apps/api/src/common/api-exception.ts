import { HttpException } from '@nestjs/common';

/** Every error leaves the API as `{error:{code,message,field?}}` (HALLEY-SPEC §5). */
export class ApiException extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    public readonly field?: string,
    status = 400,
  ) {
    super({ error: { code, message, ...(field ? { field } : {}) } }, status);
  }
}

export const fail = (code: string, message: string, field?: string, status = 400): never => {
  throw new ApiException(code, message, field, status);
};
