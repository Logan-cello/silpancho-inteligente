export const v2es = {
  orderRecovered:
    "Pedido #{{id}} ya registrado. Recuperamos la confirmación original; no se creó otro pedido.",
  conflict:
    "La operación entra en conflicto con el estado actual. Actualiza los datos y revisa antes de reintentar.",
  movements: "Movimientos de inventario",
  movementIntro:
    "Registra entradas y mermas reales. El historial conserva quién, cuándo y por qué.",
  purchase: "Compra / reposición",
  waste: "Merma",
  opening: "Saldo inicial V2",
  cancellation: "Devolución por cancelación",
  movementKind: "Tipo de movimiento",
  ingredient: "Insumo",
  reason: "Motivo",
  actor: "Responsable",
  date: "Fecha",
  optionalCost: "Costo por unidad (opcional)",
  movementHelp:
    "Cantidad positiva en g, ml o unid; unid debe ser entero. El costo opcional de compra reemplaza el costo actual, no es un promedio contable.",
  movementSaved: "Movimiento guardado.",
  noMovements: "Todavía no hay movimientos registrados.",
  movementHistory: "Historial reciente (hasta 100)",
  orderHistory: "Historial de pedidos",
  cancelled: "Cancelado",
  cancelOrder: "Cancelar pedido completo",
  confirmCancellation: "Confirmar cancelación",
  cancellationHelp:
    "Solo pedidos V2 completos, aún pendientes y con reserva verificable. La API valida tus permisos y devuelve exactamente los insumos reservados una sola vez.",
  cannotCancel:
    "No cancelable: preparado, antiguo, cancelado o sin permiso. Los pedidos V1 no tienen reserva verificable.",
  orderCancelled: "Pedido cancelado; inventario restaurado.",
  retrySafety:
    "Los reintentos conservan la clave del mismo carrito. Cambiar productos o ubicación inicia una intención nueva.",
  evaluations: "Comparaciones guardadas",
  createEvaluation: "Guardar comparación con Groq",
  evaluationIntro:
    "La regla y Groq reciben la misma instantánea. Se guardan resultados reales, incluso intentos no disponibles.",
  savedEvidence: "Evidencia guardada",
  unsavedPreview: "Vista actual no guardada",
  success: "Respuesta válida",
  aiUnavailable: "IA no disponible · no es un resultado exitoso",
  snapshot: "Huella de la instantánea",
  latency: "Tiempo real",
  noEvaluations: "Aún no hay comparaciones guardadas.",
  evaluateWarning:
    "Envía únicamente el contexto de negocio necesario al proveedor configurado en el servidor. No envía contraseñas. No aplica recomendaciones.",
  attempts: "Intentos",
  successes: "Respuestas válidas",
  unavailableAttempts: "No disponibles",
  reviewedCount: "Revisadas",
  accepted: "Aceptada",
  rejected: "Rechazada",
  acceptanceRate: "Aceptación humana",
  averageLatency: "Tiempo medio (éxitos)",
  metricsHelp:
    "La aceptación usa solo revisiones humanas. No mide precisión, ahorro ni mejora de ventas. Sin medición se muestra —.",
  humanReview: "Guardar revisión humana",
  decision: "Decisión",
  rating: "Valoración (1–5)",
  notes: "Notas de revisión",
  reviewSaved: "Revisión guardada; no se aplicaron cambios al negocio.",
  reviewedBy: "Revisado por",
  reviewPending: "Pendiente de revisión humana",
  noAiReview: "Sin respuesta válida de IA: no admite revisión.",
  accounts: "Cuentas y seguridad",
  accountIntro:
    "Cuentas individuales, contraseñas y respaldo local bajo control humano.",
  role: "Rol",
  createAccount: "Crear cuenta individual",
  passwordRule:
    "Usa al menos 12 caracteres y una contraseña distinta para cada persona. Las cuentas de demostración existentes no se rotan automáticamente.",
  accountCreated: "Cuenta creada.",
  resetPassword: "Restablecer contraseña",
  resetConfirm:
    "Confirmo el restablecimiento y la revocación de todas las sesiones de esta cuenta.",
  passwordReset: "Contraseña restablecida; sesiones anteriores revocadas.",
  changePassword: "Cambiar mi contraseña",
  currentPassword: "Contraseña actual",
  newPassword: "Nueva contraseña",
  confirmPassword: "Confirmar nueva contraseña",
  passwordMismatch: "Las contraseñas nuevas no coinciden.",
  passwordChanged: "Contraseña cambiada. Ingresa nuevamente.",
  passwordLogout:
    "Al guardar se cierran todas tus sesiones; deberás iniciar sesión con la contraseña nueva.",
  backup: "Copia de seguridad local",
  backupWarning:
    "Archivo sensible: incluye datos del negocio y hashes de contraseñas. Guárdalo de forma segura; no lo publiques ni lo subas al repositorio. No hay restauración automática.",
  backupConsent: "Entiendo que descargaré un archivo sensible en este equipo.",
  downloadBackup: "Descargar copia SQLite",
  backupSaved: "Copia descargada.",
  helpV2: "Reglas de V2",
  helpMovements:
    "Administración registra compras y mermas con motivo. No se permiten cantidades negativas ni inventario bajo cero. El historial inicial parte del saldo migrado, sin inventar operaciones anteriores.",
  helpOrders:
    "Un reintento del mismo carrito usa la misma clave. Solo se cancelan pedidos completos V2 aún pendientes; no se devuelven platos preparados ni reservas antiguas no verificables. Caja cancela los propios y administración cualquiera elegible.",
  helpEvidence:
    "Las comparaciones guardan la misma instantánea para regla e IA, tiempo real y revisión humana. Si Groq no está configurado o falla, se guarda No disponible, nunca un éxito ficticio. La clave se configura solo en el .env del servidor.",
  helpSecurity:
    "Crea cuentas individuales, rota las cuentas de demostración explícitamente y cambia tu contraseña en Cuentas y seguridad. Todo cambio de contraseña revoca sesiones. Los respaldos son sensibles y solo se descargan por decisión de administración.",
  helpLocal:
    "V2 es una demostración local con datos de referencia, no un servicio de producción. Conserva datos y credenciales existentes; no reinicia saldos ni rota contraseñas automáticamente.",
};

export const v2en: Record<keyof typeof v2es, string> = {
  orderRecovered:
    "Order #{{id}} was already registered. Original confirmation recovered; no duplicate order was created.",
  conflict:
    "This operation conflicts with the current state. Refresh the data and review before retrying.",
  movements: "Inventory movements",
  movementIntro:
    "Record real purchases and waste. History preserves who, when, and why.",
  purchase: "Purchase / replenishment",
  waste: "Waste",
  opening: "V2 opening balance",
  cancellation: "Cancellation return",
  movementKind: "Movement type",
  ingredient: "Ingredient",
  reason: "Reason",
  actor: "Actor",
  date: "Date",
  optionalCost: "Unit cost (optional)",
  movementHelp:
    "Positive quantity in g, ml, or units; units must be whole numbers. Optional purchase cost replaces the current cost; it is not an accounting average.",
  movementSaved: "Movement saved.",
  noMovements: "No movements recorded yet.",
  movementHistory: "Recent history (up to 100)",
  orderHistory: "Order history",
  cancelled: "Cancelled",
  cancelOrder: "Cancel entire order",
  confirmCancellation: "Confirm cancellation",
  cancellationHelp:
    "Only complete V2 orders, still pending with a verifiable reservation. The API checks your permissions and returns exactly the reserved ingredients once.",
  cannotCancel:
    "Not cancellable: prepared, legacy, cancelled, or not permitted. V1 orders have no verifiable reservation.",
  orderCancelled: "Order cancelled; inventory restored.",
  retrySafety:
    "Retries keep the same cart key. Changing products or location starts a new intent.",
  evaluations: "Saved comparisons",
  createEvaluation: "Save comparison with Groq",
  evaluationIntro:
    "The rule and Groq receive the same snapshot. Real results are saved, including unavailable attempts.",
  savedEvidence: "Saved evidence",
  unsavedPreview: "Current unsaved preview",
  success: "Valid response",
  aiUnavailable: "AI unavailable · not a successful result",
  snapshot: "Snapshot fingerprint",
  latency: "Actual elapsed time",
  noEvaluations: "No saved comparisons yet.",
  evaluateWarning:
    "Sends only necessary business context to the server-configured provider. Does not send passwords. Does not apply recommendations.",
  attempts: "Attempts",
  successes: "Valid responses",
  unavailableAttempts: "Unavailable",
  reviewedCount: "Reviewed",
  accepted: "Accepted",
  rejected: "Rejected",
  acceptanceRate: "Human acceptance",
  averageLatency: "Mean time (successes)",
  metricsHelp:
    "Acceptance uses human reviews only. It does not measure accuracy, savings, or sales improvement. Missing measurements display —.",
  humanReview: "Save human review",
  decision: "Decision",
  rating: "Rating (1–5)",
  notes: "Review notes",
  reviewSaved: "Review saved; no business changes were applied.",
  reviewedBy: "Reviewed by",
  reviewPending: "Awaiting human review",
  noAiReview: "No valid AI response: review is unavailable.",
  accounts: "Accounts & security",
  accountIntro:
    "Individual accounts, passwords, and local backups under human control.",
  role: "Role",
  createAccount: "Create individual account",
  passwordRule:
    "Use at least 12 characters and a distinct password for each person. Existing demo accounts are not automatically rotated.",
  accountCreated: "Account created.",
  resetPassword: "Reset password",
  resetConfirm:
    "I confirm this reset and the revocation of all sessions for this account.",
  passwordReset: "Password reset; previous sessions revoked.",
  changePassword: "Change my password",
  currentPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm new password",
  passwordMismatch: "The new passwords do not match.",
  passwordChanged: "Password changed. Sign in again.",
  passwordLogout:
    "Saving ends all your sessions; sign in again with the new password.",
  backup: "Local backup",
  backupWarning:
    "Sensitive file: includes business data and password hashes. Store it securely; never publish or upload it to the repository. There is no automatic restore.",
  backupConsent:
    "I understand I will download a sensitive file to this device.",
  downloadBackup: "Download SQLite backup",
  backupSaved: "Backup downloaded.",
  helpV2: "V2 rules",
  helpMovements:
    "Management records purchases and waste with a reason. Negative quantities and stock below zero are not allowed. Opening history begins at the migrated balance without inventing earlier movements.",
  helpOrders:
    "Retrying the same cart uses the same key. Only entire pending V2 orders can be cancelled; prepared food and unverifiable legacy reservations are never returned. Cashiers cancel their own eligible orders and admins any eligible order.",
  helpEvidence:
    "Comparisons save the same snapshot for rule and AI, actual elapsed time, and human review. Missing or failed Groq is saved as Unavailable, never fabricated success. Configure its key only in the server .env.",
  helpSecurity:
    "Create individual accounts, explicitly rotate demo accounts, and change your password under Accounts & security. Every password change revokes sessions. Backups are sensitive and downloaded only by an explicit admin decision.",
  helpLocal:
    "V2 is a local demonstration with reference data, not a production service. It preserves existing data and credentials; it does not reset balances or automatically rotate passwords.",
};
