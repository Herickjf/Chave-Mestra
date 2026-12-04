import { Router } from 'express';
import type { Config } from '../config.js';
import { createAuthLimiter } from '../middleware/rateLimit.js';
import type { AuthService } from '../services/auth.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { demoHashSchema } from '../validation/auth.schemas.js';

/**
 * Rotas públicas e stateless da tela "Como funciona": nada é lido ou gravado no banco.
 * O Argon2id é caro de propósito, então a rota tem janela própria de rate limit.
 */
export function createDemoRouter(config: Config, auth: AuthService) {
  const router = Router();
  const demoLimiter = createAuthLimiter(config.DEMO_RATE_LIMIT);

  router.post(
    '/argon2',
    demoLimiter,
    asyncHandler(async (request, response) => {
      const { authKey } = demoHashSchema.parse(request.body);
      response.set('Cache-Control', 'no-store');
      response.json(await auth.previewAuthHash(authKey));
    }),
  );

  return router;
}
