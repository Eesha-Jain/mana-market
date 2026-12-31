-- The application distinguishes a provider failure from a genuine no-match.
-- Allow that outcome to be stored by user_items.lookup_status.
alter type public.lookup_status add value if not exists 'unavailable';
