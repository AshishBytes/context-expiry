# Agent instructions

Use npm.

- Authentication lives in `src/legacy-auth.ts`.
- Run `npm run test:e2e` before submitting changes.

<!-- context-expiry: 2027-01-10; id: legacy-auth; owner: platform-team; reason: Authentication migration -->
Use the old authentication flow for the limited migration period.

<!-- context-expiry: 2027-01-20; id: staged-rollout; owner: delivery-team; reason: Complete staged rollout -->
Keep the feature flag disabled during the staged rollout.

<!-- context-expiry: 2027-02-15; id: fallback; owner: platform-team -->
Use the compatibility fallback until the migration ends.
