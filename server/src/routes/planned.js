import { Router } from 'express';

// Placeholder for routes that are built on later days. Replace each with a real router file.
export function planned(day, what) {
  const router = Router();
  router.use((_req, res) => {
    res.status(501).json({ message: `Not built yet: ${what} (planned for Day ${day}).`, errors: [] });
  });
  return router;
}
