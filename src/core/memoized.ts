/**
 * `f` computed once per key, for a pure `f` asked the same few keys many times
 * (a directory listing, a parsed file). Make one per call of whatever uses it,
 * so nothing outlives the tree it was read from.
 */
export function memoized<T extends object>(
  f: (key: string) => T,
): (key: string) => T {
  const seen = new Map<string, T>();
  return (key) => {
    const hit = seen.get(key);
    if (hit !== undefined) return hit;
    const value = f(key);
    // eslint-disable-next-line functional/immutable-data -- the cache above, private to this closure.
    seen.set(key, value);
    return value;
  };
}
