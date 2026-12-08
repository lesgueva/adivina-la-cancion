variable "project_id" {
  type        = string
  description = "ID del proyecto de Google Cloud (el que creas con gcloud en docs/SETUP.md)."
}

variable "github_owner" {
  type        = string
  default     = "lesgueva"
  description = "Usuario u organización de GitHub dueño del repositorio."
}

variable "github_repo" {
  type        = string
  default     = "adivina-la-cancion"
  description = "Nombre del repositorio de GitHub."
}

variable "region" {
  type        = string
  default     = "europe-west1"
  description = "Región del bucket de estado."
}
