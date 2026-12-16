# Smart-HR-Time Flow V3.0 — Enterprise Master Requirements
**Organization:** Lao State Enterprise Holding (LHSE / ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)
**Primary Language:** Lao (`lo`), Secondary: English (`en`)
**Timezone / Currency / Format:** `Asia/Vientiane`, `LAK`, `DD/MM/YYYY`, 24-hour time

## Official Organization Units
| Unit Code | Lao Name | English Name | Type | Status |
| :--- | :--- | :--- | :--- | :--- |
| `ADM-FIN` | ພະແນກບໍລິຫານບັນຊີການເງິນ | Administration, Accounting & Finance | Department | `APPROVED` |
| `BIZ-PLAN` | ພະແນກທຸລະກິດແຜນການ | Business & Planning | Department | `APPROVED` |
| `FLY-ASH` | ພະແນກທຸລະກິດຂີ້ເທົ່າລອຍ | Fly Ash Business | Department | `APPROVED` |
| `DEV` | ພະແນກພັດທະນາ | Development | Department | `APPROVED` |
| `AUDIT` | ຫ້ອງການກວດສອບພາຍໃນ | Internal Audit Office | Department | `APPROVED` |
| `BOD` | ຄະນະອຳນວຍການ | Executive Management | Executive Unit | `NEEDS_APPROVAL` (Provisional Code) |

## Non-Negotiable Security & Data Governance Requirements
1. **Default-Deny RBAC & Department Isolation:** Every Firestore collection and Express `/api/v1/*` route enforces authentication (`email_verified == true`), RBAC module/action checks, and department scoping.
2. **Restricted Column Filtering (Excel Import):** `ຊາວໜຸ່ມ`, `ກຳມະບານ`, `ພັກສຳຮອງ`, `ພັກສົມບູນ`, `ຊົນເຜົ່າ`, aliases `ພັກ` / `ສະມາຊິກພັກ` / `ສະມາຊິກພັກສົມບູນ`, default `ສາສະໜາ`, and pending HR fields (`ວັນເດືອນປີເກິດ`, `ສັງກັດລັດ`, `ແມ່ຍິງ`, `ສາຍສາມັນ`, `ວິຊາສະເພາະ`, `ທິດສະດີ`) plus unknown columns are scrubbed server-side before preview, persistence, logs, exports, or AI.
3. **Truthful Hardware & Policy Posture:** ZKTeco K50 live device adapter reports `NOT_CONFIGURED` until verified on site; Lao tax/SSO policies start as `NEEDS_APPROVAL`; dashboards calculate live counts dynamically from Firestore with zero hardcoded employee totals.
4. **Database Portability Architecture:** Repository interfaces (`/src/repositories/interfaces.ts`) decouple domain operations from Firestore for future PostgreSQL migration.
