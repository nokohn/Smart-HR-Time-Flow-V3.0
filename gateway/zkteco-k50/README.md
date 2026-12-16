# ZKTeco K50 Local Gateway Adapter (LHSE)

- **Integration Status**: `NOT_CONFIGURED`
- **Protocol**: Pending verification of actual ZKTeco K50 firmware / local LAN protocol.
- **Security Invariant**: Device must NEVER be exposed directly to the public internet. Only attendance check-in/out event timestamps and device user PINs are transmitted; fingerprint and facial biometric templates are NEVER collected or transferred.
- **Supported Fallback**: USB attendance log import (`attlog.dat` / `.csv`) via `/api/v1/attendance/usb-parse`.
