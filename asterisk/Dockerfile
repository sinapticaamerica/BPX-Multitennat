FROM debian:bookworm-slim

LABEL maintainer="Sinaptica PBX Team"
LABEL description="Asterisk 20 LTS with PJSIP, ARI, PostgreSQL Realtime"

ENV ASTERISK_VERSION=20.11.1
ENV DEBIAN_FRONTEND=noninteractive

# ── Dependencias del sistema ──────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential wget curl git \
    libssl-dev libncurses5-dev libjansson-dev \
    libsqlite3-dev libxml2-dev libxslt1-dev \
    libedit-dev uuid-dev libpq-dev \
    libsrtp2-dev libspandsp-dev \
    libopus-dev libvpx-dev \
    libasound2-dev \
    sox mpg123 \
    netcat-openbsd \
    gettext-base \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# ── Compilar Asterisk 20 ──────────────────────────────────
WORKDIR /usr/src

RUN wget -q https://downloads.asterisk.org/pub/telephony/asterisk/asterisk-${ASTERISK_VERSION}.tar.gz \
    && tar -xzf asterisk-${ASTERISK_VERSION}.tar.gz \
    && cd asterisk-${ASTERISK_VERSION} \
    && contrib/scripts/get_mp3_source.sh || true \
    && ./configure \
        --with-pjproject-bundled \
        --with-jansson-bundled \
        --with-srtp \
        --with-ssl \
        --with-postgres \
    && make menuselect.makeopts \
    && menuselect/menuselect \
        --enable res_pjsip \
        --enable res_pjsip_endpoint_identifier_user \
        --enable res_pjsip_endpoint_identifier_ip \
        --enable res_pjsip_registrar \
        --enable res_pjsip_outbound_registration \
        --enable res_pjsip_session \
        --enable chan_pjsip \
        --enable res_ari \
        --enable res_ari_channels \
        --enable res_ari_bridges \
        --enable res_ari_endpoints \
        --enable res_ari_events \
        --enable res_ari_recordings \
        --enable res_config_pgsql \
        --enable res_srtp \
        --enable codec_opus \
        --enable app_queue \
        --enable app_voicemail \
        --enable app_confbridge \
        --enable app_dial \
        --enable app_playback \
        --enable app_record \
        --enable app_agi \
        --enable pbx_ael \
        --enable pbx_lua \
        --enable func_realtime \
        --enable res_realtime \
        menuselect.makeopts \
    && make -j$(nproc) \
    && make install \
    && make samples \
    && make config \
    && ldconfig \
    && cd /usr/src \
    && rm -rf asterisk-${ASTERISK_VERSION}* \
    && rm -rf /tmp/*

# ── Usuario asterisk ─────────────────────────────────────
RUN groupadd -r asterisk && useradd -r -g asterisk -d /var/lib/asterisk asterisk \
    && chown -R asterisk:asterisk \
        /var/lib/asterisk \
        /var/log/asterisk \
        /var/spool/asterisk \
        /var/run/asterisk \
        /etc/asterisk

# ── Entrypoint ────────────────────────────────────────────
COPY scripts/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 5060/udp 5060/tcp 5061/tcp 8088 8089 5038
EXPOSE 10000-10100/udp

USER asterisk
ENTRYPOINT ["/entrypoint.sh"]
CMD ["asterisk", "-f", "-U", "asterisk", "-G", "asterisk"]
