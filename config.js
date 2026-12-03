// Configuración de Recados Benidorm.
// Si dejas SUPABASE_URL o SUPABASE_ANON_KEY vacíos, la app funciona en MODO DEMO:
// todo se guarda en este navegador y no se envía nada a ningún servidor.
window.APP_CONFIG = {
  SUPABASE_URL: "",       // p. ej. "https://xxxx.supabase.co"
  SUPABASE_ANON_KEY: "",  // clave pública "anon" (nunca la service_role)

  // Teléfono del coordinador que verá el cliente (déjalo vacío para ocultar el botón).
  COORDINADOR_TELEFONO: "",

  // Tarifa orientativa del servicio en euros, sin contar lo que se compra.
  // VALOR DE EJEMPLO: ponle el precio real antes de abrir el servicio.
  TARIFA_BASE: 5,
};
