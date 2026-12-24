# ລາຍງານ Phase 02 — Database, Firebase & Security Hardening

**ໂຄງການ:** Smart-HR-Time-Flow V3.3.0  
**ວັນທີ:** 24/12/2026  
**ຂອບເຂດ:** Firebase Authentication, Firestore Rules, Storage Rules, ການກວດຄວາມຖືກຕ້ອງຂອງ User Profile, CI Security Gate  
**ຜົນຕັດສິນ:** `PARTIAL — SOURCE CHANGES READY FOR CI VALIDATION; LIVE FIREBASE VERIFICATION BLOCKED`

## 1. Backup ກ່ອນແກ້ໄຂ

- ສ້າງ Backup ZIP ຈາກ Source ກ່ອນແກ້ໄຂ: `Smart-HR-Time-Flow-V3.0-PHASE_02-BACKUP-20261224.zip`
- SHA-256 ຂອງ Source ZIP ແລະ Backup ZIP ກົງກັນ:
  `c3fb9aa9b5a5ee5eaa45d45ae408615b876ab60e31c91815bd464bea4fabb067`
- ກວດຢືນຢັນດ້ວຍ `sha256sum` ກ່ອນເລີ່ມປ່ຽນແປງ.

## 2. ການປັບປຸງ Source Code

### 2.1 Backend — ກວດ User Profile ຈາກ Firestore ໃຫ້ເຂັ້ມງວດຂຶ້ນ

ໄຟລ໌ `server/middleware/auth.ts`:

- ບັງຄັບ `users/{uid}.uid` ຕ້ອງມີ ແລະກົງກັບ UID ຈາກ Firebase ID Token.
- ບັງຄັບ `organizationId == LHSE`.
- ກວດຮູບແບບ `departmentId` ກ່ອນໃຊ້ເປັນສ່ວນໜຶ່ງຂອງສິດ.
- ກວດ `departmentScopes` ວ່າເປັນ Array ທີ່ຖືກຮູບແບບ, ບໍ່ເກີນ 32 ລາຍການ ແລະບໍ່ຮັບ wildcard/ຄ່າ `UNASSIGNED`.
- ຫ້າມບັນຊີທີ່ມີສິດສູງໃຊ້ `departmentId = UNASSIGNED`.
- ກວດ `tokenVersion` ໃຫ້ເປັນຈຳນວນເຕັມທີ່ປອດໄພ ແລະມີຄ່າຢ່າງໜ້ອຍ 1.

### 2.2 Firestore Security Rules

ໄຟລ໌ `firestore.rules`:

- ເພີ່ມການກວດ Department ID ແລະ Role Template ຕາມລາຍການບົດບາດທີ່ລະບົບຮອງຮັບ.
- ກຳນົດ `category` ໃຫ້ເປັນ `ADMIN` ຫຼື `USER`.
- ກຳນົດ `tokenVersion` ແລະ `version` ເປັນ Integer ແລະຫ້າມຄ່າຕ່ຳກວ່າ 1.
- ຈຳກັດ `departmentScopes` ແລະ `allowedModules` ບໍ່ເກີນ 32 ລາຍການ.
- ປະຕິເສດ wildcard scope (`*`, `ALL`, `UNASSIGNED`).
- ຮັກສາ Global Default-Deny ເຫມືອນເດີມ.

### 2.3 ຊຸດທົດສອບໃໝ່

- ເພີ່ມ `tests/security/phase02FirebaseProfileValidation.test.ts` ກວດ UID, Organization, Department, Scopes, UNASSIGNED ແລະ Token Version.
- ເພີ່ມ Emulator Test `V33-P02-001` ໃນ `tests/security/firestoreRules.emulator.test.ts` ເພື່ອປະຕິເສດ Role, Department, Token Version ແລະ Scope ທີ່ບໍ່ຖືກຕ້ອງ.

### 2.4 CI Security Release Gate

ໄຟລ໌ `.github/workflows/security-release-gate.yml`:

- ປັບຊື່ Workflow ເປັນ V3.3.0.
- ປ່ຽນຂັ້ນຕອນ Rules Lint ໃຫ້ໃຊ້ `npm run lint:rules` ເພື່ອກວດທັງ `firestore.rules` ແລະ `storage.rules`.
- ຮັກສາ Strict Emulator Gate ໄວ້; ຫ້າມປິດການກວດ ຫຼືປ່ຽນໃຫ້ຂ້າມ Test.

## 3. ຜົນກວດ Static Audit

| ລາຍການ | ຜົນ |
|---|---|
| Backup SHA-256 | PASS |
| Firebase JSON configuration parsing | PASS |
| Firebase Project ID alignment | PASS |
| Named Firestore Database ID alignment ລະຫວ່າງ `firebase.json` ແລະ `firebase-applet-config.json` | PASS |
| Firestore Global Default-Deny | PASS |
| Storage Global Default-Deny | PASS |
| Backend Profile Validation static checks | PASS |
| Firestore Rules delimiter/brace balance | PASS |
| Changed TypeScript syntax transpilation | PASS |
| Security Release Gate YAML parsing | PASS |
| CI Rules Lint ກວດທັງ Firestore ແລະ Storage | PASS |

## 4. ຂໍ້ຈຳກັດ ແລະລາຍການທີ່ຍັງບໍ່ຜ່ານການຢືນຢັນ

1. ການຕິດຕັ້ງ Dependency ດ້ວຍ `npm install` ໝົດເວລາ (Timeout); `node_modules` ບໍ່ມີ. ດັ່ງນັ້ນ TypeScript Full Type Check, Vitest, Rules ESLint ແລະ Build ຍັງບໍ່ໄດ້ດຳເນີນຈົນສຳເລັດ.
2. Firebase Emulator Suite ຍັງບໍ່ໄດ້ຮັນ. ແມ່ນມີ Java 21 ແຕ່ຂາດ Dependency ແລະ Firebase CLI ໃນ Environment ນີ້.
3. ພົບວ່າ App ໃຊ້ Named Firestore Database `ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`, ແຕ່ `firebase.emulator.json` ແລະ Emulator Test ປັດຈຸບັນໃຊ້ `ctx.firestore()` ແບບ Default Database. ຕ້ອງກວດຢືນຢັນການຈຳລອງ Named Database ໃນ CI ກ່ອນຖືວ່າການທົດສອບກົງກັບ Target Database.
4. `storage.rules` ຍັງຕ້ອງການ Custom Claims (`lhseStatus`, `lhseRole`, `lhseDept`, `lhseTokenVersion`). ຍັງບໍ່ພົບກະບວນການຕິດຕັ້ງ/ອອກ Claims ໃນ Source ແລະບໍ່ມີສິດ IAM ເຂົ້າເຖິງ Firebase ເພື່ອຢືນຢັນ. ຄົງການປະຕິເສດແບບ Fail-Closed ໄວ້; ຫ້າມຜ່ອນ Rules ເພື່ອໃຫ້ Upload ໃຊ້ໄດ້ຊົ່ວຄາວ.
5. ບໍ່ສາມາດກວດ Firebase Authentication Providers, MFA, Password Policy, Authorized Domains ຫຼືສະຖານະ IAM ຈາກ Firebase Console ໄດ້.
6. ບໍ່ໄດ້ Export/Backup ຂໍ້ມູນ Firestore ຫຼື Firebase Auth Users. ມີພຽງ Source Code Backup ເທົ່ານັ້ນ.
7. ZIP ບໍ່ມີ `.git`; ຈຶ່ງຍັງຢືນຢັນ Git Commit SHA ຕົ້ນທາງບໍ່ໄດ້.

## 5. ສະຖານະປະຕິບັດ

- Source Code Hardening: ດຳເນີນການແລ້ວ.
- Static Audit: ຜ່ານລາຍການກວດທີ່ສາມາດເຮັດໄດ້ໃນ Environment ນີ້.
- Full Type Check / Unit Test / Emulator Test / Build: ຍັງບໍ່ຢືນຢັນ.
- Live Firebase Auth / Firestore / Storage: ຍັງບໍ່ໄດ້ປ່ຽນແປງ.
- Production / Staging Deployment: ບໍ່ໄດ້ດຳເນີນ.
- Phase 03 (Overtime Removal): ບໍ່ໄດ້ເລີ່ມ.

**ຂໍ້ສະຫຼຸບ:** Phase 02 ຍັງບໍ່ຄວນປິດເປັນ PASS. ຕ້ອງຮັນ GitHub Actions ໃຫ້ຜ່ານ, ຢືນຢັນ Named Database Emulator Coverage, ກວດ Custom Claims/IAM ແລະສຳຮອງຂໍ້ມູນ Firebase ກ່ອນການປ່ຽນແປງ Live.
