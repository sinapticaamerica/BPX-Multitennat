FROM debian:bookworm-slim

LABEL description="Kamailio 5.7 SIP Proxy - Multi-Tenant PBX"

ENV KAMAILIO_VERSION=5.7.4
ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    kamailio \
    kamailio-postgres-modules \
    kamailio-tls-modules \
    kamailio-utils-modules \
    kamailio-extra-modules \
    kamailio-websocket-modules \
    kamailio-json-modules \
    kamailio-redis-modules \
    netcat-openbsd \
    gettext-base \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY kamailio.cfg /etc/kamailio/kamailio.cfg

EXPOSE 5080/udp 5080/tcp 5081/tcp

CMD ["kamailio", "-DD", "-E", "-f", "/etc/kamailio/kamailio.cfg"]
