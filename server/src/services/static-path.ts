import path from 'node:path';

/**
 * Resolves a request path safely inside `baseDir`, returning null if the path
 * attempts directory traversal, contains null bytes, or points to the root itself.
 */
export function resolveSafeStaticPath(baseDir: string, reqPath: string): string | null {
  if (!reqPath || reqPath === '/') return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(reqPath);
  } catch {
    return null;
  }

  if (decoded.includes('\0')) return null;

  const normalizedRel = decoded.replace(/^\/+/, '');
  if (!normalizedRel) return null;

  const resolvedBase = path.resolve(baseDir);
  const candidate = path.resolve(resolvedBase, normalizedRel);
  const prefix = resolvedBase.endsWith(path.sep) ? resolvedBase : `${resolvedBase}${path.sep}`;

  if (!candidate.startsWith(prefix)) {
    return null;
  }

  return candidate;
}
