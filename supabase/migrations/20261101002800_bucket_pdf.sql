-- Step 6.2: the PDF reports go in the results bucket, next to the products they are drawn from
-- (reportes/<consulta>.pdf); the bucket only took PNG, GeoTIFF, CSV and JSON.

update storage.buckets
set allowed_mime_types = array['image/png', 'image/tiff', 'text/csv', 'application/json', 'application/pdf']
where id = 'resultados';
