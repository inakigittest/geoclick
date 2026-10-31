# Librerías del sistema incluidas en el worker

## libexpat.so.1

GDAL, dentro de las ruedas de Linux de rasterio, espera la `libexpat.so.1` del sistema; el entorno
Python de Vercel (Amazon Linux 2023, glibc 2.34) no la trae, y el worker fallaba al importar
(`ImportError: libexpat.so.1`). `geoclick_proc/__init__.py` carga esta copia antes que rasterio.

- Origen: `expat-2.5.0-6.el9_8.7.x86_64.rpm` de AlmaLinux 9 BaseOS
  (https://repo.almalinux.org/almalinux/9/BaseOS/x86_64/os/Packages/), archivo `/usr/lib64/libexpat.so.1.8.10`.
  Compilada para glibc 2.34 (la de Amazon Linux 2023); requiere hasta GLIBC_2.25.
  Las de Debian 12 y 13 exigen GLIBC_2.36 y no cargan en Vercel.
- SHA-256 del RPM: `8eff780d40cc8bc4f54dd8fd958c692be936afd065afd14eb55caac001ba40f1`
- SHA-256 de `libexpat.so.1`: `a7b821416a466d6e88a3430ed44a9609b57b9fb086410451afaba8c7798407e4`
- Licencia: MIT (`LICENSE-expat`, copiada del paquete).
- Al actualizarla: bajar el RPM más nuevo de expat de AlmaLinux 9, extraer el archivo y actualizar los hashes.
