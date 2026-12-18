/**
 * Build identifiers injected by vite.config.ts. The local dev server (server.ts) may not
 * apply that config, so fall back instead of throwing a ReferenceError.
 */
export const BUILD_SHA: string = typeof __BUILD_SHA__ !== 'undefined' ? __BUILD_SHA__ : 'local';
export const BUILD_TIME: string = typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '';
