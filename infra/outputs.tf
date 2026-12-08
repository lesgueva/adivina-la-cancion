output "site_id" { value = local.site_id }
output "site_url" { value = "https://${local.site_id}.web.app" }
output "database_url" { value = local.database_url }

# Configuración WEB de Firebase (no es secreta: identifica el proyecto; la seguridad la dan las reglas).
output "firebase_web_config" {
  value = {
    apiKey      = data.google_firebase_web_app_config.default.api_key
    authDomain  = data.google_firebase_web_app_config.default.auth_domain
    databaseURL = local.database_url
    projectId   = var.project_id
    appId       = google_firebase_web_app.default.app_id
  }
}
