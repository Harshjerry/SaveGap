variable "aws_region" {
  description = "AWS region (defaults to local AWS CLI configured region; override with ap-south-1 if preferred)"
  type        = string
  default     = "ap-southeast-1"
}

variable "project_name" {
  description = "Project prefix for SaveGap resources"
  type        = string
  default     = "savegap"
}

variable "secret_name" {
  description = "Secrets Manager secret name storing RAIL_RADAR_API_KEY and TRAFFIC_API_KEY"
  type        = string
  default     = "savegap/api-keys"
}

variable "lambda_function_name" {
  description = "Lambda function name"
  type        = string
  default     = "savegap-scorer"
}

variable "cors_allow_origins" {
  description = "Allowed CORS origins for API Gateway HTTP API"
  type        = list(string)
  default     = ["*"]
}
