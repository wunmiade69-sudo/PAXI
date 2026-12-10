create table if not exists public.user_profile_photos (
  user_id uuid primary key references public.users(id) on delete cascade,
  storage_path text not null,
  updated_at timestamptz not null default now(),
  constraint user_profile_photos_storage_path_check check (
    char_length(storage_path) between 8 and 300
    and position('/' in storage_path) > 1
  )
);

alter table public.user_profile_photos enable row level security;
grant select, insert, update, delete on public.user_profile_photos to authenticated;

create policy "Profile photos are visible to signed-in members"
  on public.user_profile_photos for select to authenticated using (true);
create policy "Users can add their own profile photo"
  on public.user_profile_photos for insert to authenticated
  with check (user_id = (select public.current_user_id()));
create policy "Users can change their own profile photo"
  on public.user_profile_photos for update to authenticated
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
create policy "Users can remove their own profile photo"
  on public.user_profile_photos for delete to authenticated
  using (user_id = (select public.current_user_id()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'paxi-profile-photos',
  'paxi-profile-photos',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do nothing;

create policy "Users can upload their own PAXI profile photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'paxi-profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and storage.extension(name) in ('jpg', 'jpeg', 'png', 'webp')
  );
create policy "Users can remove their own PAXI profile photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'paxi-profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
