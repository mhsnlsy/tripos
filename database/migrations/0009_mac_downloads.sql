-- The macOS app (DMG) is published next to the Android APK in the public `downloads` bucket.
update storage.buckets
set allowed_mime_types = array['application/vnd.android.package-archive', 'application/x-apple-diskimage', 'application/json']
where id = 'downloads';
