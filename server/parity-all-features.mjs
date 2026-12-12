// Test-only entry point for the original full API parity and persistence checks.
// The production image only ships ratings-api.mjs, with no runtime override.
import { publicFeatures } from '../src/data/publicFeatures.ts';

if (process.env.NODE_ENV !== 'test') throw new Error('Only for parity tests');
Object.assign(publicFeatures, { experience: true, salary: true, games: true });
await import('./ratings-api.mjs');
