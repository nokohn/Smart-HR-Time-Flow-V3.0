// Lightweight Workers-safe shim for `node:tty` (used by `debug` to probe terminal ANSI colors).
// Cloudflare Workers (`workerd` with `no_bundle: true`) does not expose a native `node:tty` module
// on earlier compatibility dates, so we shim it at build time.
export function isatty(): boolean {
  return false;
}

export class ReadStream {
  isTTY = false;
  isRaw = false;
  setRawMode(): this {
    return this;
  }
}

export class WriteStream {
  isTTY = false;
  columns = 80;
  rows = 24;
  getColorDepth(): number {
    return 1;
  }
  hasColors(): boolean {
    return false;
  }
  getWindowSize(): [number, number] {
    return [80, 24];
  }
}

export default {
  isatty,
  ReadStream,
  WriteStream
};
