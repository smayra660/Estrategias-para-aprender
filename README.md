# Estrategias para aprender

## Publicación con acceso autorizado

GitHub Pages publica esta aplicación sin control de acceso. La configuración de Cloudflare Worker de este repositorio valida el acceso con Supabase antes de servir los archivos. Mantén GitHub Pages activo hasta que el Worker esté desplegado y probado.

1. En Supabase, abre **SQL Editor**, crea una consulta y ejecuta `supabase/access.sql`.
2. Emite un código único por comprador ejecutando el `INSERT` de ejemplo comentado al final del SQL, con el correo correcto y un código aleatorio largo. Envía el código por un canal privado. La base de datos solo almacena su hash.
3. En Cloudflare Workers, conecta este repositorio y configura `npm run build` como comando de compilación y `npx wrangler deploy` como comando de implementación.
4. El Worker necesita únicamente la URL de Supabase y la clave **Publishable**, ya configuradas en `wrangler.jsonc`. Nunca pongas una clave `service_role`, `sb_secret_` ni la contraseña de la base de datos en el código.
5. Tras el primer despliegue, configura la dirección `https://<nombre-del-worker>.workers.dev` en **Supabase → Authentication → URL Configuration** como URL del sitio y URL de redirección permitida.
6. Prueba crear una cuenta, confirmar el correo, canjear un código asignado a ese correo y abrir la aplicación. Comprueba también que una cuenta sin código no tiene acceso.
7. Solo después de comprobar el Worker, desactiva GitHub Pages y cambia el repositorio a privado. Esto conserva el repositorio y su historial, pero el enlace anterior de GitHub Pages dejará de ser el enlace de acceso.

El acceso requiere internet para validar la autorización. Una vez servidos, los archivos podrían copiarse desde el dispositivo autorizado; ningún sistema web puede impedir que una persona copie lo que su navegador recibió.

## Validación local

```sh
npm run build
npm test
```
