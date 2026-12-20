/**
 * Office LAN Bridge utilities for connecting a physical ZKTeco K50 (TCP 4370)
 * on an office LAN to the cloud-hosted Smart-HR-Time Flow browser session.
 *
 * Security invariants:
 * - All K50 IP, TCP port, bridge port, device ID, and allowed origin inputs are strictly validated.
 * - Generated PowerShell bridge binds strictly to loopback (127.0.0.1) with exact Origin CORS
 *   (no wildcard) and carries zero Firebase tokens or API secrets.
 * - Browser helper functions only ever fetch validated http://127.0.0.1:<port> or http://localhost:<port>.
 */

export interface LocalBridgeHealthResult {
  reachable: boolean;
  pingOk: boolean;
  tcpOk: boolean;
  ip?: string;
  port?: number;
  latencyMs?: number;
  deviceIdentifier?: string;
  checkedAt?: string;
  error?: string;
}

export interface LocalBridgePullResult {
  ok: boolean;
  rawBatchText: string;
  source: 'TCP_K50' | 'LOCAL_FILE' | 'EMPTY' | 'ERROR';
  lineCount: number;
  latencyMs: number;
  error?: string;
}

export function isValidIpv4Address(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(trimmed)) return false;
  const parts = trimmed.split('.');
  return parts.every((octet) => {
    if (octet.length > 1 && octet.startsWith('0')) return false;
    const n = Number(octet);
    return Number.isInteger(n) && n >= 0 && n <= 255;
  });
}

export function isValidTcpPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isValidBridgeLoopbackPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1024 && port <= 65535;
}

export function sanitizeDeviceIdentifier(raw: string): string {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 48);
  return cleaned || 'ZK-K50-LHSE-01';
}

export function sanitizeAllowedOrigin(rawOrigin: string): string {
  const trimmed = rawOrigin.trim();
  if (!trimmed) return 'http://localhost:3000';
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:') return u.origin;
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
      return u.origin;
    }
    return 'http://localhost:3000';
  } catch {
    return 'http://localhost:3000';
  }
}

/**
 * Returns true strictly for loopback HTTP endpoints pointing to the local office PC bridge
 * (http://127.0.0.1:<1024-65535> or http://localhost:<1024-65535>).
 */
export function isLocalBridgeUrl(rawUrl?: string | null): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:') return false;
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return false;
    const portNum = Number(u.port);
    return isValidBridgeLoopbackPort(portNum);
  } catch {
    return false;
  }
}

export function normalizeLocalBridgeBaseUrl(rawUrl: string): string | null {
  if (!isLocalBridgeUrl(rawUrl)) return null;
  const u = new URL(rawUrl.trim());
  return `http://${u.hostname}:${u.port}`;
}

export function buildLocalBridgeEndpoint(bridgePort = 4371): string {
  const safePort = isValidBridgeLoopbackPort(bridgePort) ? bridgePort : 4371;
  return `http://127.0.0.1:${safePort}/attlog`;
}

export function buildK50DiagnosticCommand(ip: string, port: number): string {
  if (!isValidIpv4Address(ip) || !isValidTcpPort(port)) {
    return '';
  }
  return `ping ${ip.trim()}; Test-NetConnection -ComputerName ${ip.trim()} -Port ${port}`;
}

export function buildWindowsK50BridgeScript(opts: {
  ip: string;
  port: number;
  bridgePort?: number;
  deviceIdentifier?: string;
  allowedOrigin: string;
}): string {
  const safeIp = isValidIpv4Address(opts.ip) ? opts.ip.trim() : '192.168.1.201';
  const safePort = isValidTcpPort(opts.port) ? opts.port : 4370;
  const safeBridgePort =
    typeof opts.bridgePort === 'number' && isValidBridgeLoopbackPort(opts.bridgePort)
      ? opts.bridgePort
      : 4371;
  const safeDevId = sanitizeDeviceIdentifier(opts.deviceIdentifier || 'ZK-K50-LHSE-01');
  const safeOrigin = sanitizeAllowedOrigin(opts.allowedOrigin);

  return `# ============================================================================
# LHSE Smart-HR-Time Flow — Office PC ZKTeco K50 Local LAN Bridge (Windows)
# Device ID   : ${safeDevId}
# K50 Address : ${safeIp}:${safePort}
# Bridge URL  : http://127.0.0.1:${safeBridgePort} (Loopback-only, no admin required)
# Allowed App : ${safeOrigin}
# Privacy     : Metadata only (PIN + Timestamp). Zero fingerprint templates read.
# ============================================================================

$ErrorActionPreference = "Stop"

$K50Ip         = "${safeIp}"
$K50Port       = ${safePort}
$BridgePort    = ${safeBridgePort}
$DeviceId      = "${safeDevId}"
$AllowedOrigin = "${safeOrigin}"

function Test-K50Connectivity {
    param([string]$TargetIp, [int]$TargetPort)
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $pingOk = $false
    $tcpOk  = $false

    try {
        $ping = New-Object System.Net.NetworkInformation.Ping
        $reply = $ping.Send($TargetIp, 1500)
        if ($reply -and $reply.Status -eq [System.Net.NetworkInformation.IPStatus]::Success) {
            $pingOk = $true
        }
    } catch { $pingOk = $false }

    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect($TargetIp, $TargetPort, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(2500, $false)) {
            $client.EndConnect($iar)
            $tcpOk = $true
        }
        $client.Close()
    } catch { $tcpOk = $false }

    $sw.Stop()
    return [PSCustomObject]@{
        ok               = ($tcpOk -eq $true)
        pingOk           = $pingOk
        tcpOk            = $tcpOk
        ip               = $TargetIp
        port             = $TargetPort
        deviceIdentifier = $DeviceId
        latencyMs        = [int]$sw.ElapsedMilliseconds
        checkedAt        = (Get-Date).ToUniversalTime().ToString("o")
    }
}

function Compute-ZKChecksum {
    param([byte[]]$Buffer)
    [uint32]$sum = 0
    $i = 0
    while ($i -lt $Buffer.Length) {
        if ($i + 1 -lt $Buffer.Length) {
            [uint16]$word = [BitConverter]::ToUInt16($Buffer, $i)
            $sum += $word
        } else {
            $sum += $Buffer[$i]
        }
        while ($sum -gt 0xFFFF) {
            $sum = ($sum -band 0xFFFF) + ($sum -shr 16)
        }
        $i += 2
    }
    $sum = (-bnot $sum) -band 0xFFFF
    return [uint16]$sum
}

function New-ZKTcpPacket {
    param([uint16]$Command, [uint16]$SessionId, [uint16]$ReplyId, [byte[]]$Data = @())
    $zkLen = 8 + $Data.Length
    $zkBuf = New-Object byte[] $zkLen
    [Array]::Copy([BitConverter]::GetBytes($Command), 0, $zkBuf, 0, 2)
    [Array]::Copy([BitConverter]::GetBytes([uint16]0), 0, $zkBuf, 2, 2)
    [Array]::Copy([BitConverter]::GetBytes($SessionId), 0, $zkBuf, 4, 2)
    [Array]::Copy([BitConverter]::GetBytes($ReplyId), 0, $zkBuf, 6, 2)
    if ($Data.Length -gt 0) {
        [Array]::Copy($Data, 0, $zkBuf, 8, $Data.Length)
    }
    $chksum = Compute-ZKChecksum -Buffer $zkBuf
    [Array]::Copy([BitConverter]::GetBytes($chksum), 0, $zkBuf, 2, 2)

    $tcpBuf = New-Object byte[] (8 + $zkLen)
    $tcpBuf[0] = 0x50; $tcpBuf[1] = 0x50; $tcpBuf[2] = 0x82; $tcpBuf[3] = 0x7D
    [Array]::Copy([BitConverter]::GetBytes([uint32]$zkLen), 0, $tcpBuf, 4, 4)
    [Array]::Copy($zkBuf, 0, $tcpBuf, 8, $zkLen)
    return ,$tcpBuf
}

function Read-ExactBytes {
    param([System.Net.Sockets.NetworkStream]$Stream, [int]$Count)
    $buf = New-Object byte[] $Count
    $offset = 0
    while ($offset -lt $Count) {
        $read = $Stream.Read($buf, $offset, $Count - $offset)
        if ($read -le 0) { break }
        $offset += $read
    }
    if ($offset -lt $Count) {
        $trimmed = New-Object byte[] $offset
        [Array]::Copy($buf, 0, $trimmed, 0, $offset)
        return ,$trimmed
    }
    return ,$buf
}

function Read-ZKTcpReply {
    param([System.Net.Sockets.NetworkStream]$Stream)
    $hdr = Read-ExactBytes -Stream $Stream -Count 8
    if ($hdr.Length -lt 8) { return $null }
    if ($hdr[0] -ne 0x50 -or $hdr[1] -ne 0x50 -or $hdr[2] -ne 0x82 -or $hdr[3] -ne 0x7D) {
        return $null
    }
    $payloadLen = [BitConverter]::ToInt32($hdr, 4)
    if ($payloadLen -lt 8 -or $payloadLen -gt 10485760) { return $null }
    $body = Read-ExactBytes -Stream $Stream -Count $payloadLen
    if ($body.Length -lt 8) { return $null }
    $cmd = [BitConverter]::ToUInt16($body, 0)
    $sid = [BitConverter]::ToUInt16($body, 4)
    $rid = [BitConverter]::ToUInt16($body, 6)
    $data = New-Object byte[] ($body.Length - 8)
    if ($data.Length -gt 0) {
        [Array]::Copy($body, 8, $data, 0, $data.Length)
    }
    return [PSCustomObject]@{ Command = $cmd; SessionId = $sid; ReplyId = $rid; Data = $data }
}

function Decode-ZKTime {
    param([uint32]$Encoded)
    $sec  = $Encoded % 60; $t = [math]::Floor($Encoded / 60)
    $min  = $t % 60;       $t = [math]::Floor($t / 60)
    $hour = $t % 24;       $t = [math]::Floor($t / 24)
    $day  = ($t % 31) + 1; $t = [math]::Floor($t / 31)
    $mon  = ($t % 12) + 1; $t = [math]::Floor($t / 12)
    $year = $t + 2000
    if ($year -lt 2015 -or $year -gt 2099 -or $mon -lt 1 -or $mon -gt 12 -or $day -lt 1 -or $day -gt 31) {
        return $null
    }
    return ("{0:D4}-{1:D2}-{2:D2} {3:D2}:{4:D2}:{5:D2}" -f [int]$year, [int]$mon, [int]$day, [int]$hour, [int]$min, [int]$sec)
}

function Get-ZKTecoK50AttLog {
    param([string]$TargetIp, [int]$TargetPort)
    $lines = New-Object System.Collections.Generic.List[string]
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect($TargetIp, $TargetPort, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne(3000, $false)) {
            return [PSCustomObject]@{ Ok = $false; Source = "ERROR"; Lines = @(); Error = "TCP connect timeout ($TargetIp:$TargetPort)" }
        }
        $client.EndConnect($iar)
        $stream = $client.GetStream()
        $stream.ReadTimeout = 4000
        $stream.WriteTimeout = 3000

        # 1. CMD_CONNECT (1000)
        $pkt = New-ZKTcpPacket -Command 1000 -SessionId 0 -ReplyId 0
        $stream.Write($pkt, 0, $pkt.Length)
        $reply = Read-ZKTcpReply -Stream $stream
        if (-not $reply) {
            return [PSCustomObject]@{ Ok = $false; Source = "ERROR"; Lines = @(); Error = "No handshake reply from K50" }
        }
        if ($reply.Command -eq 2005) {
            return [PSCustomObject]@{ Ok = $false; Source = "ERROR"; Lines = @(); Error = "K50 requires CommKey authentication (disable CommKey or place attlog.dat next to bridge)" }
        }
        $sessionId = [uint16]$reply.SessionId
        $replyId   = [uint16](($reply.ReplyId + 1) -band 0xFFFF)

        # 2. CMD_ATTLOG_RRQ (13)
        $reqPkt = New-ZKTcpPacket -Command 13 -SessionId $sessionId -ReplyId $replyId
        $stream.Write($reqPkt, 0, $reqPkt.Length)
        $attReply = Read-ZKTcpReply -Stream $stream

        $rawStream = New-Object System.IO.MemoryStream
        if ($attReply -and $attReply.Command -eq 1500 -and $attReply.Data.Length -ge 4) {
            # CMD_PREPARE_DATA: collect chunks until CMD_ACK_OK (2000) or size met
            $expectedBytes = [BitConverter]::ToInt32($attReply.Data, 0)
            while ($rawStream.Length -lt $expectedBytes) {
                $chunk = Read-ZKTcpReply -Stream $stream
                if (-not $chunk) { break }
                if ($chunk.Command -eq 1501 -and $chunk.Data.Length -gt 0) {
                    $rawStream.Write($chunk.Data, 0, $chunk.Data.Length)
                } elseif ($chunk.Command -eq 2000) {
                    break
                }
            }
        } elseif ($attReply -and $attReply.Command -eq 1501 -and $attReply.Data.Length -gt 0) {
            $rawStream.Write($attReply.Data, 0, $attReply.Data.Length)
        }

        # 3. CMD_EXIT (1001)
        try {
            $exitPkt = New-ZKTcpPacket -Command 1001 -SessionId $sessionId -ReplyId ([uint16](($replyId + 1) -band 0xFFFF))
            $stream.Write($exitPkt, 0, $exitPkt.Length)
        } catch {}

        $allBytes = $rawStream.ToArray()
        # Standard ZKTeco 40-byte attendance log buffer (4-byte size prefix + N * 40 bytes)
        $offset = 0
        if ($allBytes.Length -ge 44 -and (($allBytes.Length - 4) % 40 -eq 0)) {
            $offset = 4
        }
        if ($allBytes.Length -ge ($offset + 40) -and (($allBytes.Length - $offset) % 40 -eq 0)) {
            for ($pos = $offset; $pos + 40 -le $allBytes.Length; $pos += 40) {
                $pinRaw = [System.Text.Encoding]::ASCII.GetString($allBytes, $pos + 2, 24).Trim([char]0, ' ')
                if (-not $pinRaw) {
                    $uid = [BitConverter]::ToUInt16($allBytes, $pos)
                    $pinRaw = "$uid"
                }
                $encTime = [BitConverter]::ToUInt32($allBytes, $pos + 27)
                $ts = Decode-ZKTime -Encoded $encTime
                $punchState = $allBytes[$pos + 31]
                if ($pinRaw -and $ts) {
                    $lines.Add("$pinRaw\`t$ts\`t0\`t$punchState")
                }
            }
        }
        return [PSCustomObject]@{ Ok = $true; Source = "TCP_K50"; Lines = $lines.ToArray(); Error = "" }
    } catch {
        return [PSCustomObject]@{ Ok = $false; Source = "ERROR"; Lines = @(); Error = $_.Exception.Message }
    } finally {
        if ($client) { try { $client.Close() } catch {} }
    }
}

function Get-LocalFallbackAttLog {
    $dir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
    $candidates = Get-ChildItem -Path $dir -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '(attlog.*\.dat|\.csv)$' } |
        Sort-Object LastWriteTime -Descending
    foreach ($f in $candidates) {
        $txt = Get-Content -Path $f.FullName -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
        if ($txt -and $txt.Trim().Length -gt 0) {
            return $txt.Trim()
        }
    }
    return ""
}

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  LHSE Smart-HR-Time Flow — ZKTeco K50 Office LAN Bridge" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Device ID : $DeviceId"
Write-Host "  K50 LAN   : $K50Ip : $K50Port"
Write-Host "  Bridge    : http://127.0.0.1:$BridgePort"
Write-Host "  Origin    : $AllowedOrigin"
Write-Host ""

Write-Host "[1/2] Testing K50 network reachability (Ping + TCP $K50Port)..." -ForegroundColor Yellow
$initCheck = Test-K50Connectivity -TargetIp $K50Ip -TargetPort $K50Port
if ($initCheck.pingOk) {
    Write-Host "  [OK] Ping $K50Ip succeeded" -ForegroundColor Green
} else {
    Write-Host "  [WARN] Ping $K50Ip did not reply (ICMP may be blocked or IP unreachable)" -ForegroundColor Yellow
}
if ($initCheck.tcpOk) {
    Write-Host "  [OK] TCP $($K50Ip):$($K50Port) OPEN ($($initCheck.latencyMs)ms)" -ForegroundColor Green
} else {
    Write-Host "  [FAIL] TCP $($K50Ip):$($K50Port) unreachable — check K50 IP, Port, LAN cable, or Firewall" -ForegroundColor Red
}

Write-Host ""
Write-Host "[2/2] Starting local bridge on http://127.0.0.1:$BridgePort/ ..." -ForegroundColor Yellow
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$BridgePort/")
$listener.Start()
Write-Host "  [READY] Bridge is running. Keep this window open while syncing in Smart-HR-Time Flow." -ForegroundColor Green
Write-Host "  Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        $req = $ctx.Request
        $res = $ctx.Response

        $origin = $req.Headers["Origin"]
        if ($origin -and $origin -ne $AllowedOrigin) {
            $res.StatusCode = 403
            $errBytes = [System.Text.Encoding]::UTF8.GetBytes('{"ok":false,"error":"Origin not allowed"}')
            $res.ContentType = "application/json; charset=utf-8"
            $res.OutputStream.Write($errBytes, 0, $errBytes.Length)
            $res.Close()
            continue
        }

        $res.Headers["Access-Control-Allow-Origin"] = $AllowedOrigin
        $res.Headers["Access-Control-Allow-Private-Network"] = "true"
        $res.Headers["Access-Control-Allow-Methods"] = "GET, OPTIONS"
        $res.Headers["Access-Control-Allow-Headers"] = "Content-Type"
        $res.Headers["Vary"] = "Origin"

        if ($req.HttpMethod -eq "OPTIONS") {
            $res.StatusCode = 204
            $res.Close()
            continue
        }

        $path = $req.Url.AbsolutePath.ToLowerInvariant()
        if ($path -eq "/health") {
            $health = Test-K50Connectivity -TargetIp $K50Ip -TargetPort $K50Port
            $json = $health | ConvertTo-Json -Compress
            $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
            $res.StatusCode = 200
            $res.ContentType = "application/json; charset=utf-8"
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
            $res.Close()
            Write-Host ("[{0}] GET /health -> Ping={1} TCP={2} ({3}ms)" -f (Get-Date -Format "HH:mm:ss"), $health.pingOk, $health.tcpOk, $health.latencyMs) -ForegroundColor Cyan
        } elseif ($path -eq "/attlog") {
            $pull = Get-ZKTecoK50AttLog -TargetIp $K50Ip -TargetPort $K50Port
            $bodyText = ""
            $src = "EMPTY"
            if ($pull.Ok -and $pull.Lines.Length -gt 0) {
                $bodyText = ($pull.Lines -join "\`n")
                $src = "TCP_K50"
            } else {
                $localTxt = Get-LocalFallbackAttLog
                if ($localTxt) {
                    $bodyText = $localTxt
                    $src = "LOCAL_FILE"
                } elseif (-not $pull.Ok) {
                    $res.StatusCode = 502
                    $res.Headers["X-LHSE-Bridge-Source"] = "ERROR"
                    $errBytes = [System.Text.Encoding]::UTF8.GetBytes($pull.Error)
                    $res.ContentType = "text/plain; charset=utf-8"
                    $res.OutputStream.Write($errBytes, 0, $errBytes.Length)
                    $res.Close()
                    Write-Host ("[{0}] GET /attlog -> ERROR: {1}" -f (Get-Date -Format "HH:mm:ss"), $pull.Error) -ForegroundColor Red
                    continue
                }
            }
            $res.StatusCode = 200
            $res.Headers["X-LHSE-Bridge-Source"] = $src
            $res.ContentType = "text/plain; charset=utf-8"
            $bytes = [System.Text.Encoding]::UTF8.GetBytes($bodyText)
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
            $res.Close()
            $lineCount = if ($bodyText) { ($bodyText -split "\`n").Length } else { 0 }
            Write-Host ("[{0}] GET /attlog -> {1} ({2} rows)" -f (Get-Date -Format "HH:mm:ss"), $src, $lineCount) -ForegroundColor Green
        } else {
            $res.StatusCode = 404
            $res.Close()
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
`;
}

export async function probeLocalK50Bridge(bridgeEndpoint: string): Promise<LocalBridgeHealthResult> {
  const baseUrl = normalizeLocalBridgeBaseUrl(bridgeEndpoint);
  if (!baseUrl) {
    return {
      reachable: false,
      pingOk: false,
      tcpOk: false,
      error: 'Invalid local bridge URL (must be http://127.0.0.1:<port> or http://localhost:<port>)'
    };
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) {
      return {
        reachable: false,
        pingOk: false,
        tcpOk: false,
        error: `Local bridge returned HTTP ${res.status}`
      };
    }
    const data = (await res.json()) as Partial<LocalBridgeHealthResult>;
    return {
      reachable: true,
      pingOk: Boolean(data.pingOk),
      tcpOk: Boolean(data.tcpOk),
      ip: typeof data.ip === 'string' ? data.ip : undefined,
      port: typeof data.port === 'number' ? data.port : undefined,
      latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
      deviceIdentifier: typeof data.deviceIdentifier === 'string' ? data.deviceIdentifier : undefined,
      checkedAt: typeof data.checkedAt === 'string' ? data.checkedAt : undefined
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      reachable: false,
      pingOk: false,
      tcpOk: false,
      error: isAbort
        ? 'Local bridge timed out (6s). Ensure LHSE-K50-Bridge.ps1 is running on this PC.'
        : 'Local bridge is not running on this office PC yet.'
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function pullLocalK50AttLog(bridgeEndpoint: string): Promise<LocalBridgePullResult> {
  const startedMs = Date.now();
  const baseUrl = normalizeLocalBridgeBaseUrl(bridgeEndpoint);
  if (!baseUrl) {
    return {
      ok: false,
      rawBatchText: '',
      source: 'ERROR',
      lineCount: 0,
      latencyMs: 0,
      error: 'Invalid local bridge URL'
    };
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${baseUrl}/attlog`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });
    const text = await res.text();
    const latencyMs = Math.max(1, Date.now() - startedMs);
    if (!res.ok) {
      return {
        ok: false,
        rawBatchText: '',
        source: 'ERROR',
        lineCount: 0,
        latencyMs,
        error: text.trim() || `Local bridge returned HTTP ${res.status}`
      };
    }
    const sourceHeader = (res.headers.get('X-LHSE-Bridge-Source') || 'EMPTY').toUpperCase();
    const source: LocalBridgePullResult['source'] =
      sourceHeader === 'TCP_K50'
        ? 'TCP_K50'
        : sourceHeader === 'LOCAL_FILE'
        ? 'LOCAL_FILE'
        : 'EMPTY';
    const trimmed = text.trim();
    const lineCount = trimmed ? trimmed.split(/\r?\n/).filter((l) => l.trim()).length : 0;
    return {
      ok: true,
      rawBatchText: trimmed,
      source,
      lineCount,
      latencyMs
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedMs);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      rawBatchText: '',
      source: 'ERROR',
      lineCount: 0,
      latencyMs,
      error: isAbort
        ? 'Local Office PC bridge timed out while pulling K50 logs.'
        : 'Cannot reach Local Office PC bridge (127.0.0.1). Run LHSE-K50-Bridge.ps1 on this PC.'
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function triggerScriptDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
