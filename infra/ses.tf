locals {
  domain           = "chekk.live"
  mail_from_domain = "mail.${local.domain}"
  email_from       = "ChekkPoint <no-reply@${local.domain}>"
  smtp_host        = "email-smtp.${data.aws_region.current.region}.amazonaws.com"
}

resource "aws_sesv2_account_suppression_attributes" "this" {
  suppressed_reasons = ["BOUNCE", "COMPLAINT"]
}

resource "aws_sesv2_configuration_set" "transactional" {
  configuration_set_name = "chekkpoint-transactional"

  # Mail carries sign-in codes and reset links, so never fall back to plaintext.
  delivery_options {
    tls_policy = "REQUIRE"
  }

  reputation_options {
    reputation_metrics_enabled = true
  }

  sending_options {
    sending_enabled = true
  }

  suppression_options {
    suppressed_reasons = ["BOUNCE", "COMPLAINT"]
  }
}

resource "aws_sesv2_email_identity" "domain" {
  email_identity         = local.domain
  configuration_set_name = aws_sesv2_configuration_set.transactional.configuration_set_name

  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }
}

resource "aws_sesv2_email_identity_mail_from_attributes" "domain" {
  email_identity         = aws_sesv2_email_identity.domain.email_identity
  mail_from_domain       = local.mail_from_domain
  behavior_on_mx_failure = "USE_DEFAULT_VALUE"
}

resource "aws_iam_user" "smtp" {
  name = "chekkpoint-ses-smtp"
}

resource "aws_iam_user_policy" "smtp" {
  name = "send-as-${local.domain}"
  user = aws_iam_user.smtp.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = "ses:SendRawEmail"
      Resource = [
        aws_sesv2_email_identity.domain.arn,
        aws_sesv2_configuration_set.transactional.arn,
      ]
    }]
  })
}

resource "aws_iam_access_key" "smtp" {
  user = aws_iam_user.smtp.name
}

output "dns_records" {
  description = "Records to add to the chekk.live zone in Railway. Names are relative to chekk.live."
  value = concat(
    [for token in aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens : {
      type     = "CNAME"
      name     = "${token}._domainkey"
      value    = "${token}.dkim.amazonses.com"
      priority = null
    }],
    [
      {
        type     = "MX"
        name     = trimsuffix(local.mail_from_domain, ".${local.domain}")
        value    = "feedback-smtp.${data.aws_region.current.region}.amazonses.com"
        priority = 10
      },
      {
        type     = "TXT"
        name     = trimsuffix(local.mail_from_domain, ".${local.domain}")
        value    = "v=spf1 include:amazonses.com ~all"
        priority = null
      },
      {
        type     = "TXT"
        name     = "_dmarc"
        value    = "v=DMARC1; p=quarantine; adkim=r; aspf=r"
        priority = null
      },
    ],
  )
}

output "email_from" {
  description = "EMAIL_FROM for the Railway ChekkPoint service"
  value       = local.email_from
}

output "smtp_url" {
  description = "SMTP_URL for the Railway ChekkPoint service"
  value       = "smtps://${aws_iam_access_key.smtp.id}:${urlencode(aws_iam_access_key.smtp.ses_smtp_password_v4)}@${local.smtp_host}:465"
  sensitive   = true
}
