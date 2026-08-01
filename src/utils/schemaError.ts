/**
 * Turn PostgREST / Supabase schema-cache errors into actionable copy.
 * Typical when local schema.sql is ahead of the linked project.
 */
export function formatSchemaOrDbError(err: unknown, fallback: string): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof err === 'object' &&
            err &&
            'message' in err &&
            typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : '';

  if (!message) return fallback;

  const lower = message.toLowerCase();
  if (
    lower.includes('schema cache') ||
    lower.includes('could not find the') ||
    (lower.includes('column') && lower.includes('does not exist'))
  ) {
    return (
      `${fallback} Database schema is out of date ` +
      `(missing column). Run supabase/migrations/20260731_schema_sync_and_tags.sql ` +
      `in the Supabase SQL editor, then reload the schema cache. Details: ${message}`
    );
  }

  return message || fallback;
}
