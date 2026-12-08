variable "project_id" {
  type        = string
  description = "ID del proyecto de Google Cloud."
}

variable "region" {
  type    = string
  default = "europe-west1"
}

variable "database_region" {
  type        = string
  default     = "europe-west1"
  description = "Región de la Realtime Database: us-central1, europe-west1 o asia-southeast1."
}

variable "site_id" {
  type        = string
  default     = ""
  description = "Id del sitio de Firebase Hosting (por defecto «<proyecto>-app»; la web queda en https://<id>.web.app)."
}

variable "manage_database" {
  type        = bool
  default     = true
  description = "Que Terraform cree la Realtime Database. Ponlo a false si la creas a mano."
}

variable "database_url" {
  type        = string
  default     = ""
  description = "Solo si manage_database=false: dirección de tu base de datos (https://….firebasedatabase.app)."
}

variable "manage_auth" {
  type        = bool
  default     = true
  description = "Que Terraform active la identidad anónima. Ponlo a false si la activas a mano."
}

variable "budget_billing_account" {
  type        = string
  default     = ""
  description = "Opcional: id de la cuenta de facturación para crear un aviso de gasto (vacío = no crear)."
}

variable "budget_eur" {
  type    = number
  default = 1
}
