# Infraestructura de Firebase para «Adivina la canción». La aplica GitHub Actions (workflow `infra`).
terraform {
  required_version = ">= 1.5"
  required_providers {
    google      = { source = "hashicorp/google", version = "~> 6.0" }
    google-beta = { source = "hashicorp/google-beta", version = "~> 6.0" }
  }
  # El bucket se pasa con -backend-config="bucket=..." (lo crea bootstrap/).
  backend "gcs" { prefix = "infra" }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.project_id
}

locals {
  site_id      = var.site_id != "" ? var.site_id : "${var.project_id}-app"
  database_url = var.manage_database ? google_firebase_database_instance.default[0].database_url : (var.database_url != "" ? var.database_url : "https://${var.project_id}-default-rtdb.firebaseio.com")
}

resource "google_project_service" "apis" {
  for_each = toset([
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    "firebasedatabase.googleapis.com",
    "identitytoolkit.googleapis.com",
    "apikeys.googleapis.com",
  ])
  service            = each.value
  disable_on_destroy = false
}

resource "google_firebase_project" "default" {
  provider   = google-beta
  project    = var.project_id
  depends_on = [google_project_service.apis]
}

resource "google_firebase_web_app" "default" {
  provider        = google-beta
  project         = var.project_id
  display_name    = "Adivina la canción"
  deletion_policy = "DELETE"
  depends_on      = [google_firebase_project.default]
}

data "google_firebase_web_app_config" "default" {
  provider   = google-beta
  project    = var.project_id
  web_app_id = google_firebase_web_app.default.app_id
}

resource "google_firebase_hosting_site" "default" {
  provider   = google-beta
  project    = var.project_id
  site_id    = local.site_id
  app_id     = google_firebase_web_app.default.app_id
  depends_on = [google_firebase_project.default]
}

# Realtime Database. Si tu cuenta no permite crearla por API (plan Spark), pon manage_database=false
# y créala a mano una vez en la consola de Firebase (docs/SETUP.md, «Sin tarjeta»).
resource "google_firebase_database_instance" "default" {
  count       = var.manage_database ? 1 : 0
  provider    = google-beta
  project     = var.project_id
  region      = var.database_region
  instance_id = "${var.project_id}-default-rtdb"
  type        = "DEFAULT_DATABASE"
  depends_on  = [google_firebase_project.default]
}

# Identidad anónima: cada móvil entra sin registrarse. Si no puede gestionarse por API, manage_auth=false
# y se activa a mano («Authentication → Método de acceso → Anónimo»).
resource "google_identity_platform_config" "default" {
  count   = var.manage_auth ? 1 : 0
  project = var.project_id
  sign_in {
    allow_duplicate_emails = false
    anonymous { enabled = true }
  }
  authorized_domains = [
    "localhost",
    "${var.project_id}.firebaseapp.com",
    "${var.project_id}.web.app",
    "${local.site_id}.web.app",
    "${local.site_id}.firebaseapp.com",
  ]
  depends_on = [google_firebase_project.default]
}

# Aviso de gasto opcional (solo si indicas la cuenta de facturación y la cuenta de despliegue tiene permiso sobre ella).
resource "google_billing_budget" "alert" {
  count           = var.budget_billing_account != "" ? 1 : 0
  billing_account = var.budget_billing_account
  display_name    = "Adivina la canción: aviso de gasto"
  budget_filter {
    projects = ["projects/${var.project_id}"]
  }
  amount {
    specified_amount {
      currency_code = "EUR"
      units         = tostring(var.budget_eur)
    }
  }
  threshold_rules { threshold_percent = 0.5 }
  threshold_rules { threshold_percent = 1.0 }
}
