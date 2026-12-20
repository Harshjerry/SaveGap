output "score_url" {
  description = "Full HTTP API endpoint URL for POST /score"
  value       = "${aws_apigatewayv2_api.http_api.api_endpoint}/score"
}

output "lambda_function_name" {
  description = "Deployed Lambda function name"
  value       = aws_lambda_function.scorer.function_name
}

output "secret_arn" {
  description = "Secrets Manager ARN for RAIL_RADAR_API_KEY and TRAFFIC_API_KEY"
  value       = aws_secretsmanager_secret.api_keys.arn
}
