# Recados Benidorm

Web publicada: https://ediyandier-dev.github.io/benirider/

App web para pedir recados a domicilio en Benidorm, pensada para personas a las que les cuesta salir de casa.

**Cómo funciona:** el cliente pide un recado → todos los ayudantes aprobados reciben el aviso → el primero que lo acepta lo hace → cobra al terminar (ticket + servicio, en efectivo, Bizum o tarjeta).

Tres vistas en `app.html`:

| Vista | Qué hace |
|---|---|
| `#cliente` | Pedir recado (letra grande, botones grandes) y seguir cómo va. Sin cuenta: el móvil guarda el código del recado. |
| `#ayudante` | Registro, recados libres (sin dirección hasta aceptarlo), aceptar, «voy de camino», «hecho» y cobro. |
| `#coordinador` | Todos los recados, asignar o liberar, cancelar, aprobar y desactivar ayudantes, cobrado del día. |

## Modo demo

Si `config.js` no tiene `SUPABASE_URL` y `SUPABASE_ANON_KEY`, la app funciona sola en el navegador (localStorage).
Abre una pestaña como cliente y otra como ayudante: al pedir un recado, al ayudante le llega el aviso al momento.

## Pasar a real con Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. **SQL Editor** → pega `supabase/schema.sql` → Run.
3. **Authentication → URL Configuration**: añade la URL de la web (GitHub Pages) en *Site URL* y *Redirect URLs*.
4. En `config.js` pon `SUPABASE_URL` y la clave **anon** (Project Settings → API). Nunca la `service_role`.
5. Entra como coordinador con tu correo y ejecuta el `insert into public.coordinadores…` del final del SQL.
6. Avisos fuera de la app (opcional):
   - Despliega la función: `supabase functions deploy notificar --no-verify-jwt`
   - Pon los secretos `WEBHOOK_SECRET`, `APP_URL` y, si los usas, `TELEGRAM_BOT_TOKEN`, `RESEND_API_KEY`, `RESEND_FROM`.
   - **Database → Webhooks** → nuevo: tabla `recados`, evento `INSERT`, tipo *Supabase Edge Functions* → `notificar`, cabecera `x-webhook-secret` con el mismo valor.

Dentro de la app, los ayudantes con la pestaña abierta reciben el aviso en tiempo real (sonido + notificación del navegador).

## Privacidad

- Los ayudantes no ven dirección ni teléfono del cliente hasta que aceptan el recado.
- Los avisos (Telegram/correo) no llevan datos personales.
- Todo está protegido con Row Level Security.

## Ajustes

`config.js`: `TARIFA_BASE` (precio orientativo del servicio, **valor de ejemplo, ponle el real**) y `COORDINADOR_TELEFONO` (muestra el botón «Prefiero llamar»).
