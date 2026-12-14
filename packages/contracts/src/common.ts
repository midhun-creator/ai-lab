import { z } from 'zod';

export const Id = z.uuid();
export const IsoDateTime = z.iso.datetime({ offset: true });

export const PageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).optional(),
  q: z.string().trim().max(200).optional(),
});
export type PageQuery = z.infer<typeof PageQuerySchema>;

export const PageInfoSchema = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});

export function paginated<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), page: PageInfoSchema });
}
export type Paginated<T> = { data: T[]; page: { nextCursor: string | null; hasMore: boolean } };

export const ServerTimeSchema = z.object({ now: IsoDateTime });
