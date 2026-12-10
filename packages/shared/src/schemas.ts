import { z } from 'zod';

export const API_ERROR_CODES = [
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'NOT_FOUND',
  'CONFLICT',
  'BUSY',
  'INTERNAL',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);

export const apiErrorSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string().min(1),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export function apiResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.discriminatedUnion('ok', [
    z.object({
      ok: z.literal(true),
      data: dataSchema,
    }),
    z.object({
      ok: z.literal(false),
      error: apiErrorSchema,
    }),
  ]);
}

export type ApiResponse<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: ApiError;
    };

export const ARTICLE_STATUSES = ['draft', 'published'] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];
export const articleStatusSchema = z.enum(ARTICLE_STATUSES);

const HTTPS_URL_REGEX = /^https:\/\/[^\s/$.?#][^\s]*$/i;

const optionalHttpsUrlSchema = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || HTTPS_URL_REGEX.test(value), {
    message: 'URL must use https://',
  });

const optionalTextSchema = (max: number) => z.string().trim().max(max);

const isoDateTimeSchema = z
  .string()
  .trim()
  .datetime({ offset: true });

export const categorySchema = z.object({
  slug: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(100),
  order: z.number().int().nonnegative(),
});

export type Category = z.infer<typeof categorySchema>;

export const editorRoleSchema = z.enum(['editor', 'admin']);
export type EditorRole = z.infer<typeof editorRoleSchema>;

export const editorSchema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(1).max(120),
  role: editorRoleSchema,
  active: z.boolean(),
});

export type Editor = z.infer<typeof editorSchema>;

export const articleSchema = z.object({
  id: z.string().trim().uuid(),
  slug: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(150),
  summary: z.string().trim().min(1).max(300),
  body: z.string().min(1).max(45000),
  categorySlug: z.string().trim().min(1).max(80),
  tags: z.array(z.string().trim().min(1).max(40)).max(20),
  coverUrl: optionalHttpsUrlSchema.default(''),
  coverAlt: optionalTextSchema(240).default(''),
  sourceName: optionalTextSchema(120).default(''),
  sourceUrl: optionalHttpsUrlSchema.default(''),
  authorName: z.string().trim().min(1).max(120),
  status: articleStatusSchema,
  featured: z.boolean(),
  publishedAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  version: z.number().int().positive(),
});

export type Article = z.infer<typeof articleSchema>;

export const articleSummarySchema = articleSchema.omit({ body: true });
export type ArticleSummary = z.infer<typeof articleSummarySchema>;

export function isPublicArticle(article: Pick<Article, 'status' | 'publishedAt'>, nowMs = Date.now()): boolean {
  if (article.status !== 'published') {
    return false;
  }
  const publishedMs = Date.parse(article.publishedAt);
  if (Number.isNaN(publishedMs)) {
    return false;
  }
  return publishedMs <= nowMs;
}

export const healthDataSchema = z.object({
  time: isoDateTimeSchema,
});
export type HealthData = z.infer<typeof healthDataSchema>;

export const homeDataSchema = z.object({
  featured: z.array(articleSummarySchema),
  latest: z.array(articleSummarySchema),
  categories: z.array(categorySchema),
});
export type HomeData = z.infer<typeof homeDataSchema>;

export const listQuerySchema = z.object({
  category: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(12),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export const listDataSchema = z.object({
  items: z.array(articleSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(30),
});
export type ListData = z.infer<typeof listDataSchema>;

export const articleQuerySchema = z.object({
  slug: z.string().trim().min(1),
});
export type ArticleQuery = z.infer<typeof articleQuerySchema>;

export const articleDataSchema = z.object({
  article: articleSchema,
  related: z.array(articleSummarySchema).max(4),
});
export type ArticleData = z.infer<typeof articleDataSchema>;

export const categoriesDataSchema = z.object({
  categories: z.array(categorySchema),
});
export type CategoriesData = z.infer<typeof categoriesDataSchema>;

export const feedQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});
export type FeedQuery = z.infer<typeof feedQuerySchema>;

export const feedDataSchema = z.object({
  items: z.array(articleSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(50),
});
export type FeedData = z.infer<typeof feedDataSchema>;

export const createArticleInputSchema = articleSchema
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    version: true,
  })
  .extend({
    slug: z.string().trim().max(160).optional(),
  });
export type CreateArticleInput = z.input<typeof createArticleInputSchema>;

export const updateArticleInputSchema = z.object({
  id: z.string().trim().uuid(),
  version: z.number().int().positive(),
  slug: z.string().trim().min(1).max(160).optional(),
  title: z.string().trim().min(1).max(150).optional(),
  summary: z.string().trim().min(1).max(300).optional(),
  body: z.string().min(1).max(45000).optional(),
  categorySlug: z.string().trim().min(1).max(80).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  coverUrl: optionalHttpsUrlSchema.optional(),
  coverAlt: optionalTextSchema(240).optional(),
  sourceName: optionalTextSchema(120).optional(),
  sourceUrl: optionalHttpsUrlSchema.optional(),
  authorName: z.string().trim().min(1).max(120).optional(),
  status: articleStatusSchema.optional(),
  featured: z.boolean().optional(),
  publishedAt: isoDateTimeSchema.optional(),
});
export type UpdateArticleInput = z.infer<typeof updateArticleInputSchema>;

export const adminGetInputSchema = z.object({
  id: z.string().trim().uuid(),
});
export type AdminGetInput = z.infer<typeof adminGetInputSchema>;

export const adminPublishInputSchema = z.object({
  id: z.string().trim().uuid(),
  version: z.number().int().positive(),
  publishedAt: isoDateTimeSchema.optional(),
});
export type AdminPublishInput = z.infer<typeof adminPublishInputSchema>;

export const adminUnpublishInputSchema = z.object({
  id: z.string().trim().uuid(),
  version: z.number().int().positive(),
});
export type AdminUnpublishInput = z.infer<typeof adminUnpublishInputSchema>;

export const adminListQuerySchema = z.object({
  status: articleStatusSchema.optional(),
  q: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;

export const adminListDataSchema = z.object({
  items: z.array(articleSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(50),
});
export type AdminListData = z.infer<typeof adminListDataSchema>;

export const adminSessionDataSchema = z.object({
  editor: editorSchema,
  expiresAt: isoDateTimeSchema,
});
export type AdminSessionData = z.infer<typeof adminSessionDataSchema>;

export const adminLoginDataSchema = adminSessionDataSchema.extend({
  sessionToken: z.string().min(1).optional(),
});
export type AdminLoginData = z.infer<typeof adminLoginDataSchema>;

export const adminLogoutDataSchema = z.object({
  loggedOut: z.literal(true),
});
export type AdminLogoutData = z.infer<typeof adminLogoutDataSchema>;

export const adminRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('admin.login'),
    idToken: z.string().min(1),
  }),
  z.object({
    action: z.literal('admin.session'),
    sessionToken: z.string().min(1).optional(),
    idToken: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('admin.logout'),
  }),
  z.object({
    action: z.literal('admin.list'),
    idToken: z.string().min(1).optional(),
    sessionToken: z.string().min(1).optional(),
    payload: adminListQuerySchema.optional(),
  }),
  z.object({
    action: z.literal('admin.get'),
    idToken: z.string().min(1).optional(),
    sessionToken: z.string().min(1).optional(),
    payload: adminGetInputSchema,
  }),
  z.object({
    action: z.literal('admin.create'),
    idToken: z.string().min(1).optional(),
    sessionToken: z.string().min(1).optional(),
    payload: createArticleInputSchema,
  }),
  z.object({
    action: z.literal('admin.update'),
    idToken: z.string().min(1).optional(),
    sessionToken: z.string().min(1).optional(),
    payload: updateArticleInputSchema,
  }),
  z.object({
    action: z.literal('admin.publish'),
    idToken: z.string().min(1).optional(),
    sessionToken: z.string().min(1).optional(),
    payload: adminPublishInputSchema,
  }),
  z.object({
    action: z.literal('admin.unpublish'),
    idToken: z.string().min(1).optional(),
    sessionToken: z.string().min(1).optional(),
    payload: adminUnpublishInputSchema,
  }),
]);

export type AdminRequest = z.infer<typeof adminRequestSchema>;
