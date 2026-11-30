/**
 * Al eliminar a alguien guardamos su id (y el username, para copias sin id).
 * Eso evita que la cookie o un sync viejo lo revivan.
 * Un id nuevo con el mismo username es un alta deliberada: no está retirado.
 */

export function normalizeIdentity(value: string | null | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function isRetiredUser(
  user: { id?: string | null; username?: string | null },
  retired: readonly string[]
): boolean {
  if (!retired.length) return false;
  const banned = new Set(
    retired.map((entry) => normalizeIdentity(entry)).filter(Boolean)
  );
  const id = normalizeIdentity(user.id);
  if (id && banned.has(id)) return true;
  if (!id && banned.has(normalizeIdentity(user.username))) return true;
  return false;
}

export function withoutRetiredUsers<
  T extends { id?: string | null; username?: string | null },
>(users: readonly T[], retired: readonly string[]): T[] {
  if (!retired.length) return [...users];
  return users.filter((user) => !isRetiredUser(user, retired));
}

/** Quita el username de la lista. El id viejo sigue retirado. */
export function releaseRetiredUsername(
  retired: readonly string[],
  username: string
): string[] {
  const key = normalizeIdentity(username);
  if (!key) return [...retired];
  return retired.filter((entry) => normalizeIdentity(entry) !== key);
}
