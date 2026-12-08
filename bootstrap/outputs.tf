output "project_id" { value = var.project_id }
output "state_bucket" { value = google_storage_bucket.tfstate.name }
output "deployer_sa" { value = google_service_account.deployer.email }
output "wif_provider" { value = google_iam_workload_identity_pool_provider.github.name }

output "github_variables" {
  description = "Los tres valores que hay que guardar como «Variables» del repositorio en GitHub (no son secretos)."
  value       = <<-EOT
    GCP_PROJECT_ID = ${var.project_id}
    WIF_PROVIDER   = ${google_iam_workload_identity_pool_provider.github.name}
    DEPLOY_SA      = ${google_service_account.deployer.email}
  EOT
}
