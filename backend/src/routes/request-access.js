import { Router } from "express";
import { createAccessHandlers, requireAccessToken } from "../services/request-access/access-handlers.js";
import { getPublicRequestStatus } from "../services/request-access/public-request-status.js";

const endpoint = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

export function createRequestAccessRouter(dependencies) {
  const handlers = createAccessHandlers(dependencies);
  const router = Router();
  router.get("/status", endpoint(getPublicRequestStatus));
  router.get("/channels", endpoint(handlers.channels));
  router.post("/challenges", endpoint(handlers.start));
  router.post("/challenges/:id/confirm", endpoint(handlers.confirm));
  router.post("/password", requireAccessToken, endpoint(handlers.createPassword));
  router.use((error, _req, res, _next) => {
    const status = error.status || 500;
    res.status(status).set("Cache-Control", "no-store").json({
      error: error.status ? error.message : "Não foi possível concluir o acesso.",
      ...(status === 429 && error.retryAfter ? { retryAfter: error.retryAfter } : {}),
    });
  });
  return router;
}

export default createRequestAccessRouter();
