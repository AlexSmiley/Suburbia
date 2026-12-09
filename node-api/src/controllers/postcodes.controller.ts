import { timingSafeEqual } from "node:crypto";
import { Router, type Request } from "express";
import { z } from "zod";
import type { PostcodesService } from "../services/postcodes.service";

const postcodeSchema = z.object({
  postcode: z.string().regex(/^\d{4}$/, "postcode must contain exactly four digits"),
  name: z
    .array(
      z
        .string()
        .max(100)
        .refine((value) => value.trim().length > 0),
    )
    .min(1)
    .max(50),
});

export const MAX_RECORDS_PER_REQUEST = 500;

/**
 * Who may write. With SUBURBIA_WRITE_KEY set, requests must send it as X-Write-Key.
 * Without a key, writes are allowed in local development but disabled on Vercel, where
 * the API is public and anyone could otherwise inject records.
 */
export function writeDenial(
  req: Request,
  env: NodeJS.ProcessEnv = process.env,
): { status: number; error: string } | null {
  const key = env.SUBURBIA_WRITE_KEY ?? "";
  if (key) {
    const supplied = Buffer.from(req.get("x-write-key") ?? "");
    const expected = Buffer.from(key);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return { status: 401, error: "A valid X-Write-Key header is required to submit postcodes." };
    }
    return null;
  }
  if (env.VERCEL) {
    return { status: 403, error: "Submitting postcodes is disabled on this deployment." };
  }
  return null;
}

const stateSchema = z.enum(["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"]);

export function createPostcodesRouter(service: PostcodesService): Router {
  const router = Router();

  router.post("/postcodes", async (req, res, next) => {
    const denied = writeDenial(req);
    if (denied) {
      return res.status(denied.status).json({ error: denied.error });
    }
    try {
      const records = z.array(postcodeSchema).max(MAX_RECORDS_PER_REQUEST).parse(req.body);
      res.status(200).json(await service.save(records));
    } catch (error) {
      next(error);
    }
  });

  router.get("/:first/:second", async (req, res, next) => {
    try {
      if (!/^\d{1,10}$/.test(req.params.first) || !/^\d{1,10}$/.test(req.params.second)) {
        return res.status(400).json({ error: "Range boundaries must be numeric postcodes." });
      }
      res.json(await service.byRange(Number(req.params.first), Number(req.params.second)));
    } catch (error) {
      next(error);
    }
  });

  router.get("/:state", async (req, res, next) => {
    const parsed = stateSchema.safeParse(req.params.state.toUpperCase());
    if (!parsed.success) {
      return res.status(404).json({ error: `Unknown state: ${req.params.state}` });
    }
    try {
      res.json(await service.byState(parsed.data));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
