-- Public bucket for the Android app's installable APK, served at
-- /storage/v1/object/public/downloads/android/TripOS.apk and linked from https://tripos.muhsinulusoy.dev/android.
-- Only CI writes to it: the upload-apk Edge Function checks a GitHub Actions OIDC token from this repository's
-- main branch and hands back a one-time signed upload URL. No storage.objects policy grants writes to anyone else.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('downloads', 'downloads', true, 52428800, array['application/vnd.android.package-archive', 'application/json'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
