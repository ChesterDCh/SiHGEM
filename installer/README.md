# Instalador SiHGEM

Instalador web para dejar SiHGEM listo en un entorno PHP + MySQL/MariaDB
(XAMPP, WAMP, Laragon, un servidor Apache con phpMyAdmin, etc.).

**Versión:** `26.12.11-#1` (formato `AA.MM.DD-#N`; cada cambio del instalador
incrementa el consecutivo del día en `installer/version.php`).

## Qué hace

1. Comprueba los requisitos del servidor (PHP, extensiones, Node.js, proyecto).
2. Conecta con MySQL/MariaDB y crea la base de datos si no existe.
3. Pide los datos de la entidad: nombre, razón social, identificación fiscal,
   dirección, teléfono, correo, moneda y nota al pie.
4. Permite elegir qué módulos instalar (los desmarcados no aparecen en el menú).
5. Crea el administrador del sitio. Valores por defecto: usuario `root` y
   contraseña `Admin123*`.
6. Genera la estructura con Prisma, carga los catálogos base y deja la
   plataforma **limpia**: sin clientes, empleados, facturas ni actividad de
   ejemplo.
7. En el primer acceso, SiHGEM obliga al administrador a cambiar la contraseña
   y le muestra un tour guiado por los módulos. Lo mismo ocurre con los
   trabajadores que Recursos Humanos da de alta.

## Requisitos

- PHP 8.0 o superior con `pdo_mysql`, `json` y `mbstring`.
- MySQL o MariaDB (el de XAMPP sirve).
- Node.js 20 o superior y las dependencias instaladas:
  `npm install` en la raíz del proyecto.
- Permisos de escritura en `apps/api` y en `installer/storage`.

Si PHP no puede ejecutar comandos (`proc_open` deshabilitado), el instalador
genera un archivo de configuración y muestra los comandos para ejecutarlos a
mano.

## Uso

1. Copie el proyecto dentro de `htdocs` (por ejemplo
   `C:\xampp\htdocs\SiHGEM`).
2. En la raíz del proyecto ejecute `npm install`.
3. Abra `http://localhost/SiHGEM/installer/` en el navegador.
4. Complete el asistente. Al finalizar, inicie la API con `npm run dev` desde
   `apps/api` y abra `http://localhost:4000`.

## Compatibilidad con Joomla u otras webs

El instalador solo usa una base de datos MySQL/MariaDB estándar. Puede convivir
con Joomla, WordPress u otra aplicación en el mismo servidor: elija un nombre de
base de datos distinto para SiHGEM (por ejemplo `sihgem`) y no se tocarán las
demás.

## Notas de seguridad

- La contraseña del administrador se guarda cifrada con bcrypt.
- El primer acceso obliga a cambiarla.
- `installer/installed.lock` evita reinstalar por accidente. Para reinstalar
  bórrelo manualmente.
- `installer/storage/` está protegido del acceso web mediante `.htaccess`; el
  archivo temporal de configuración se elimina al terminar.
