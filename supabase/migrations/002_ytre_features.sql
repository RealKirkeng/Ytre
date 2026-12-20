-- =============================================
-- Ytre Feature Migration (002)
-- Run this in your Supabase SQL Editor when ready.
-- =============================================

-- 1. Optional structured column for rebuttal / tilsvar threads on public.posts
alter table if exists public.posts
  add column if not exists reply_to jsonb;

-- 2. Public media storage bucket for article cover images, inline images, and avatars
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ytre-media',
  'ytre-media',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

-- Allow public read access to uploaded media files
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read access for ytre-media'
  ) then
    create policy "Public read access for ytre-media"
      on storage.objects for select
      using (bucket_id = 'ytre-media');
  end if;
end $$;
