# Bootstrap (se ejecuta UNA vez, a mano, en Google Cloud Shell).
# Crea lo mínimo para que GitHub Actions pueda gestionar el resto sin claves guardadas:
#   · APIs necesarias · bucket para el estado de Terraform · cuenta de servicio de despliegue
#   · Workload Identity Federation: GitHub (solo este repositorio) → cuenta de servicio, sin claves JSON.
terraform {
  required_version = ">= 1.5"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

locals {
  apis = [
    "cloudresourcemanager.googleapis.com",
    "serviceusage.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
    "storage.googleapis.com",
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    "firebasedatabase.googleapis.com",
    "identitytoolkit.googleapis.com",
    "apikeys.googleapis.com",
  ]
  # Permisos de la cuenta de despliegue: solo lo que necesita Firebase (no es propietaria del proyecto).
  deployer_roles = [
    "roles/firebase.admin",
    "roles/firebasehosting.admin",
    "roles/firebasedatabase.admin",
    "roles/identityplatform.admin",
    "roles/serviceusage.serviceUsageAdmin",
    "roles/serviceusage.apiKeysViewer",
  ]
  repo = "${var.github_owner}/${var.github_repo}"
}

resource "google_project_service" "apis" {
  for_each           = toset(local.apis)
  service            = each.value
  disable_on_destroy = false
}

resource "google_storage_bucket" "tfstate" {
  name                        = "${var.project_id}-tfstate"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning { enabled = true }
  depends_on = [google_project_service.apis]
}

resource "google_service_account" "deployer" {
  account_id   = "github-deployer"
  display_name = "GitHub Actions (Adivina la canción)"
  depends_on   = [google_project_service.apis]
}

resource "google_project_iam_member" "deployer" {
  for_each = toset(local.deployer_roles)
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_storage_bucket_iam_member" "deployer_state" {
  bucket = google_storage_bucket.tfstate.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
  depends_on                = [google_project_service.apis]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"
  display_name                       = "GitHub OIDC"
  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
    "attribute.event_name" = "assertion.event_name"
  }
  # Solo este repositorio, y solo desde la rama principal, ejecuciones programadas/manuales o pull requests del propio repo.
  attribute_condition = "assertion.repository == '${local.repo}' && (assertion.ref == 'refs/heads/main' || assertion.event_name == 'pull_request')"
  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }
}

resource "google_service_account_iam_member" "wif" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${local.repo}"
}
