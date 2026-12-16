# Smart-HR-Time Flow V3.0 Enterprise Edition

Integrated Enterprise Management System for **Lao State Enterprise Holding (LHSE / ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)**.

## Architecture Summary
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, i18next (Lao primary `lo`, English `en`), Light & Dark theme.
- **Backend API:** Node.js v22 + Express (`server.ts`, port `3000`), Helmet security headers, rate limiting, strict CORS allowlist, Firebase ID token verification (`firebase-admin/auth`), Zod request validation, ExcelJS zero-formula workbook scrubbing.
- **Persistence & Rules:** Cloud Firestore (`firestore.rules` validated via `@firebase/eslint-plugin-security-rules` and deployed cleanly).

## Running & Testing
- Development: `npm run dev` (`tsx server.ts`)
- Production Start: `npm run start` (`node server.ts`)
- Type Check: `npm run lint` (`tsc --noEmit`)
- Build SPA: `npm run build` (`vite build`)
- Automated Tests: `npm test` (`vitest run`)
