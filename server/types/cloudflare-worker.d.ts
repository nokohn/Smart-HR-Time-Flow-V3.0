declare module 'cloudflare:node' {
  export interface WorkerFetchHandler<Env = Record<string, unknown>> {
    fetch(request: Request, env?: Env, ctx?: unknown): Promise<Response>;
  }

  export function httpServerHandler<Env = Record<string, unknown>>(
    serverOrOptions: { port: number } | unknown
  ): WorkerFetchHandler<Env>;
}
