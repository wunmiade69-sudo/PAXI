-- Profile photos are private to their account. The client receives a short-lived
-- signed URL only after reading the owner's metadata row.
update storage.buckets
set public = false
where id = 'paxi-profile-photos';

drop policy if exists "Profile photos are visible to signed-in members" on public.user_profile_photos;
create policy "Users can view their own profile photo metadata"
  on public.user_profile_photos for select to authenticated
  using (user_id = (select public.current_user_id()));

drop policy if exists "Users can view their own PAXI profile photos" on storage.objects;
create policy "Users can view their own PAXI profile photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'paxi-profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
