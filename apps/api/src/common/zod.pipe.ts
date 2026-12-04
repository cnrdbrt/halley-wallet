import { PipeTransform } from '@nestjs/common';
import type { ZodTypeAny, z } from 'zod';
import { ApiException } from './api-exception';

export class ZodPipe<S extends ZodTypeAny> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const r = this.schema.safeParse(value);
    if (r.success) return r.data;
    const issue = r.error.issues[0];
    throw new ApiException('INVALID_REQUEST', issue?.message ?? 'Invalid request', issue?.path.join('.') || undefined);
  }
}

export const zBody = <S extends ZodTypeAny>(schema: S) => new ZodPipe(schema);
