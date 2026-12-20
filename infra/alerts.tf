# Lightweight SaveGap Alert Engine resources:
#   - DynamoDB table `savegap-watches` (PK=pk, SK=sk, GSI=due-watches-index, TTL=ttl)
#   - SNS topic `savegap-alerts` (per-subscriber email FilterPolicy on `sub_key`)
#   - EventBridge rule (`rate(5 minutes)`) invoking `savegap-alert-worker`
#   - API Gateway HTTP API routes: POST /watch, DELETE /watch, POST /watch/refresh
# Leaves POST /score unchanged.

resource "aws_dynamodb_table" "watches" {
  name         = "${var.project_name}-watches"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  attribute {
    name = "status"
    type = "S"
  }

  attribute {
    name = "next_poll_at"
    type = "N"
  }

  global_secondary_index {
    name            = "due-watches-index"
    hash_key        = "status"
    range_key       = "next_poll_at"
    projection_type = "ALL"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }
}

resource "aws_sns_topic" "alerts" {
  name = "${var.project_name}-alerts"
}

resource "aws_cloudwatch_log_group" "alert_lambda_logs" {
  name              = "/aws/lambda/${var.project_name}-alert-worker"
  retention_in_days = 14
}

resource "aws_iam_role" "alert_lambda_exec" {
  name               = "${var.project_name}-alert-worker-role"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

data "aws_iam_policy_document" "alert_lambda_policy" {
  statement {
    sid    = "CloudWatchLogs"
    effect = "Allow"
    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = [
      "arn:aws:logs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:log-group:/aws/lambda/${var.project_name}-alert-worker:*"
    ]
  }

  statement {
    sid       = "ReadSaveGapSecretOnly"
    effect    = "Allow"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.api_keys.arn]
  }

  statement {
    sid    = "WatchTableAccess"
    effect = "Allow"
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:DeleteItem",
      "dynamodb:Query",
      "dynamodb:Scan",
    ]
    resources = [
      aws_dynamodb_table.watches.arn,
      "${aws_dynamodb_table.watches.arn}/index/due-watches-index",
    ]
  }

  statement {
    sid    = "PublishAndSubscribeAlerts"
    effect = "Allow"
    actions = [
      "sns:Publish",
      "sns:Subscribe",
    ]
    resources = [aws_sns_topic.alerts.arn]
  }
}

resource "aws_iam_role_policy" "alert_lambda_policy" {
  name   = "${var.project_name}-alert-worker-policy"
  role   = aws_iam_role.alert_lambda_exec.id
  policy = data.aws_iam_policy_document.alert_lambda_policy.json
}

resource "aws_lambda_function" "alert_worker" {
  function_name    = "${var.project_name}-alert-worker"
  role             = aws_iam_role.alert_lambda_exec.arn
  handler          = "alert_engine.lambda_handler"
  runtime          = "python3.12"
  timeout          = 60
  memory_size      = 512
  filename         = data.archive_file.lambda_zip.output_path
  source_code_hash = data.archive_file.lambda_zip.output_base64sha256

  environment {
    variables = {
      SECRETS_ARN      = aws_secretsmanager_secret.api_keys.arn
      WATCH_TABLE      = aws_dynamodb_table.watches.name
      ALERTS_TOPIC_ARN = aws_sns_topic.alerts.arn
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.alert_lambda_logs,
    aws_iam_role_policy.alert_lambda_policy,
  ]
}

resource "aws_cloudwatch_event_rule" "alert_poll" {
  name                = "${var.project_name}-alert-poll"
  description         = "Poll active SaveGap watches where next_poll_at <= now"
  schedule_expression = "rate(5 minutes)"
}

resource "aws_cloudwatch_event_target" "alert_poll_target" {
  rule      = aws_cloudwatch_event_rule.alert_poll.name
  target_id = "savegap-alert-worker"
  arn       = aws_lambda_function.alert_worker.arn
}

resource "aws_lambda_permission" "alert_eventbridge" {
  statement_id  = "AllowEventBridgeInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.alert_worker.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.alert_poll.arn
}

resource "aws_apigatewayv2_integration" "alert_lambda" {
  api_id                 = aws_apigatewayv2_api.http_api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.alert_worker.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "watch_create" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /watch"
  target    = "integrations/${aws_apigatewayv2_integration.alert_lambda.id}"
}

resource "aws_apigatewayv2_route" "watch_delete" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "DELETE /watch"
  target    = "integrations/${aws_apigatewayv2_integration.alert_lambda.id}"
}

resource "aws_apigatewayv2_route" "watch_refresh" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /watch/refresh"
  target    = "integrations/${aws_apigatewayv2_integration.alert_lambda.id}"
}

resource "aws_lambda_permission" "alert_apigw" {
  statement_id  = "AllowAPIGatewayInvokeAlerts"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.alert_worker.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http_api.execution_arn}/*/*"
}

output "watch_table_name" {
  description = "DynamoDB table storing active SaveGap watches"
  value       = aws_dynamodb_table.watches.name
}

output "alerts_topic_arn" {
  description = "SNS topic ARN for SaveGap email alerts"
  value       = aws_sns_topic.alerts.arn
}

output "watch_url" {
  description = "Full HTTP API endpoint URL for POST/DELETE /watch"
  value       = "${aws_apigatewayv2_api.http_api.api_endpoint}/watch"
}
