// Type-check shim only; this is not an Edge runtime or acceptance fixture.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};
