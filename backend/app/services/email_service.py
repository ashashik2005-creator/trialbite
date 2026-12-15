"""
Transactional email sender for verification OTPs and password resets.
Reads SMTP credentials from environment variables (.env); never hardcodes or logs secrets/OTPs.
"""

import asyncio
from email.message import EmailMessage
import logging
import smtplib

from app.core.config import get_settings


logger = logging.getLogger("trailbite.email")


class EmailDeliveryError(RuntimeError):
    """Raised when an email cannot be delivered via SMTP."""


def _send_smtp_sync(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    settings = get_settings()
    host = settings.SMTP_HOST.strip()
    username = settings.SMTP_USERNAME.strip()
    password = settings.SMTP_PASSWORD.strip()
    if host.lower() == "smtp.gmail.com":
        # Google displays 16-char App Passwords in 4 space-separated groups
        password = password.replace(" ", "")
    from_email = settings.SMTP_FROM_EMAIL.strip() or username

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_email
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(host, settings.SMTP_PORT, timeout=10) as server:
            if username and password:
                server.login(username, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, settings.SMTP_PORT, timeout=10) as server:
            server.starttls()
            if username and password:
                server.login(username, password)
            server.send_message(msg)


async def send_email(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    """
    Send a transactional email via SMTP configured in .env.
    Raises EmailDeliveryError if SMTP_HOST is missing or delivery fails.
    """
    settings = get_settings()
    if not settings.SMTP_HOST:
        raise EmailDeliveryError(
            "Email service is not configured (missing SMTP_HOST in .env)."
        )

    try:
        await asyncio.to_thread(_send_smtp_sync, to_email, subject, text_body, html_body)
    except smtplib.SMTPAuthenticationError as exc:
        logger.warning("SMTP auth failed for %s: code=%s", to_email, exc.smtp_code)
        raise EmailDeliveryError("Could not send the code") from exc
    except (TimeoutError, OSError) as exc:
        logger.warning("SMTP network error for %s: %s", to_email, type(exc).__name__)
        raise EmailDeliveryError("Could not send the code") from exc
    except Exception as exc:
        logger.warning("SMTP delivery failed for %s: %s", to_email, type(exc).__name__)
        raise EmailDeliveryError("Could not send the code") from exc


def _render_branded_email_html(name: str, heading: str, body_copy: str, otp_code: str, note: str) -> str:
    """Render editorial Jamun email card with TrailBite wordmark header."""
    return f"""
    <div style="background:#170A12;padding:28px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#FFEFD9;">
      <div style="max-width:520px;margin:0 auto;background:#3A1B2E;border:1px solid rgba(255,239,217,0.14);border-radius:18px;overflow:hidden;">
        <div style="background:#2A1220;padding:20px 24px;color:#FFEFD9;border-bottom:1px solid rgba(255,239,217,0.12);">
          <span style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#FFEFD9;">
            Trail<span style="font-style:italic;font-weight:500;color:#E7A94B;">Bite</span>
          </span>
        </div>
        <div style="padding:26px 24px;color:#FFEFD9;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#EA7389;">{heading}</p>
          <p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#FFEFD9;">Hi {name},</p>
          <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#DBBFCF;">{body_copy}</p>
          <div style="background:#2A1220;border:1.5px dashed #E7A94B;border-radius:12px;padding:14px 18px;text-align:center;margin:0 0 18px;">
            <span style="font-size:30px;font-weight:700;letter-spacing:8px;color:#FFEFD9;font-variant-numeric:tabular-nums;">{otp_code}</span>
          </div>
          <p style="margin:0;font-size:13px;line-height:1.5;color:#DBBFCF;">{note}</p>
        </div>
      </div>
    </div>
    """


async def send_verification_otp_email(to_email: str, name: str, otp_code: str) -> None:
    """Send a 6-digit verification OTP (never logged or returned in API responses)."""
    subject = "Your TrailBite verification code"
    text_body = (
        f"Hi {name},\n\n"
        f"Your 6-digit TrailBite verification code is: {otp_code}\n\n"
        f"This code expires in 5 minutes and can only be used once.\n"
        f"If you did not create an account, you can safely ignore this email."
    )
    html_body = _render_branded_email_html(
        name=name,
        heading="Confirm Your Email",
        body_copy="Enter this 6-digit verification code to activate your TrailBite account:",
        otp_code=otp_code,
        note="This code expires in 5 minutes and works once. If you did not sign up, you can ignore this email.",
    )
    await send_email(to_email, subject, text_body, html_body)


async def send_password_reset_email(to_email: str, name: str, otp_code: str) -> None:
    """Send a 6-digit password reset OTP (never logged or returned in API responses)."""
    subject = "Your TrailBite password reset code"
    text_body = (
        f"Hi {name},\n\n"
        f"Your 6-digit TrailBite password reset code is: {otp_code}\n\n"
        f"This code expires in 5 minutes and can only be used once.\n"
        f"If you did not request a password reset, you can safely ignore this email."
    )
    html_body = _render_branded_email_html(
        name=name,
        heading="Reset Your Password",
        body_copy="Use this 6-digit verification code to set a fresh password:",
        otp_code=otp_code,
        note="This code expires in 5 minutes and can only be used once. If you did not request a reset, ignore this email.",
    )
    await send_email(to_email, subject, text_body, html_body)
