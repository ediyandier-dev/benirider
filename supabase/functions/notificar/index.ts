// Supabase Edge Function «notificar»
// Se llama desde un Database Webhook (INSERT en public.recados) y avisa a todos
// los ayudantes aprobados y activos. No envía dirección ni teléfono del cliente.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   WEBHOOK_SECRET      obligatorio: el mismo valor que pongas en la cabecera x-webhook-secret del webhook
//   APP_URL             p. ej. https://ediyandier-dev.github.io/benirider/app.html
//   TELEGRAM_BOT_TOKEN  opcional: avisos por Telegram a quien tenga telegram_chat_id
//   RESEND_API_KEY      opcional: avisos por correo
//   RESEND_FROM         opcional: remitente verificado en Resend, p. ej. "Recados <avisos@tudominio.es>"
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY ya los pone Supabase.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const TIPOS: Record<string, string> = {
  compra: "Compra", farmacia: "Farmacia", correos: "Correos y paquetes",
  gestion: "Papeles y gestiones", acompanar: "Acompañar", otro: "Otra cosa",
};
const CUANDO: Record<string, string> = { hoy: "hoy", manana: "mañana", otro: "otro día" };

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  const secreto = Deno.env.get("WEBHOOK_SECRET");
  if (!secreto || req.headers.get("x-webhook-secret") !== secreto) {
    return new Response("No autorizado", { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const r = body?.record;
  if (body?.type !== "INSERT" || body?.table !== "recados" || !r) {
    return Response.json({ ok: true, ignorado: true });
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: ayudantes, error } = await sb
    .from("ayudantes").select("nombre, email, telegram_chat_id")
    .eq("aprobado", true).eq("activo", true);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

  const appUrl = Deno.env.get("APP_URL") ?? "";
  const resumen = String(r.descripcion ?? "").slice(0, 140);
  const texto = `🔔 Nuevo recado (${TIPOS[r.tipo] ?? "Recado"}, ${CUANDO[r.cuando] ?? r.cuando}):\n${resumen}\n\nEl primero que lo acepte se lo queda.${appUrl ? `\n${appUrl}#ayudante` : ""}`;

  const tg = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const resend = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  const envios: Promise<unknown>[] = [];

  for (const a of ayudantes ?? []) {
    if (tg && a.telegram_chat_id) {
      envios.push(fetch(`https://api.telegram.org/bot${tg}/sendMessage`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: a.telegram_chat_id, text: texto }),
      }));
    }
    if (resend && from && a.email) {
      envios.push(fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${resend}` },
        body: JSON.stringify({ from, to: a.email, subject: `Nuevo recado: ${TIPOS[r.tipo] ?? "Recado"}`, text: texto }),
      }));
    }
  }
  const res = await Promise.allSettled(envios);
  const fallos = res.filter((x) => x.status === "rejected" || (x.status === "fulfilled" && !(x.value as Response).ok)).length;
  return Response.json({ ok: true, ayudantes: ayudantes?.length ?? 0, enviados: envios.length - fallos, fallos });
});
