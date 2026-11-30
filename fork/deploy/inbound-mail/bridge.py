"""Receives SMTP for one domain and posts each message to Legiara's inbound email route.

Accepts only recipients at INBOUND_EMAIL_DOMAIN, never relays, and holds no send credentials.
A failed post answers 451 so the sending MTA (Mailcow) keeps the message and retries; Legiara
saves each message once however often it arrives, so a retry after a partial failure is safe.
"""

import asyncio
import logging
import os
import urllib.error
import urllib.parse
import urllib.request

from aiosmtpd.controller import Controller

DOMAIN = os.environ["INBOUND_EMAIL_DOMAIN"].strip().lower()
SECRET = os.environ["INBOUND_EMAIL_SECRET"].strip()
TARGET = os.environ["INBOUND_TARGET_URL"]
MAX_BYTES = 25 * 1024 * 1024

log = logging.getLogger("inbound-mail")


def post(recipient: str, message: bytes) -> int:
    url = f"{TARGET}?{urllib.parse.urlencode({'to': recipient})}"
    request = urllib.request.Request(
        url,
        data=message,
        method="POST",
        headers={"Authorization": f"Bearer {SECRET}", "Content-Type": "message/rfc822"},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code
    except (urllib.error.URLError, TimeoutError) as error:
        log.warning("post failed: %s", error)
        return 0


class Handler:
    async def handle_RCPT(self, server, session, envelope, address, rcpt_options):
        if address.rsplit("@", 1)[-1].lower() != DOMAIN:
            return "550 5.7.1 Relaying denied"
        envelope.rcpt_tos.append(address)
        return "250 OK"

    async def handle_DATA(self, server, session, envelope):
        message = envelope.original_content
        for recipient in envelope.rcpt_tos:
            status = await asyncio.to_thread(post, recipient.lower(), message)
            if status == 413:
                return "552 5.3.4 Message too large"
            if not 200 <= status < 300:
                log.warning("Legiara answered %s for one recipient", status)
                return "451 4.3.0 Try again later"
        log.info("delivered to %d recipient(s)", len(envelope.rcpt_tos))
        return "250 OK"


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    logging.getLogger("mail.log").setLevel(logging.WARNING)
    controller = Controller(
        Handler(), hostname="0.0.0.0", port=2525, data_size_limit=MAX_BYTES, decode_data=False
    )
    controller.start()
    log.info("receiving for @%s on :2525", DOMAIN)
    await asyncio.Event().wait()


if __name__ == "__main__":
    asyncio.run(main())
