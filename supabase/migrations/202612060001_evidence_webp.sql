-- Phone photos are often WebP; let the private evidence bucket keep them too.
update storage.buckets
set allowed_mime_types = array(
 select distinct value from unnest(coalesce(allowed_mime_types,array[]::text[]) || array['image/webp']::text[]) as value
)
where id='bookkeeping-evidence';
