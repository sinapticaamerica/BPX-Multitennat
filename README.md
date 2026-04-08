# BPX Multi-Tenant

Sistema PBX empresarial multi-tenant con Asterisk 20, Kamailio, Node.js, React y Softphone WebRTC embebido.

```
Asterisk 20 + Kamailio + PostgreSQL 16 + Redis 7 + Node.js 20 + React 18
```

## Stack

| Capa | Tecnología |
|---|---|
| Proxy SIP | Kamailio (identificación multi-tenant por dominio) |
| Motor VoIP | Asterisk 20 LTS + PJSIP Realtime |
| Base de datos | PostgreSQL 16 (PJSIP Realtime + CDR + config) |
| Cache / Presencia | Redis 7 |
| API REST | Node.js 20 + Express + JWT |
| Frontend | React 18 + TypeScript + Tailwind CSS |
| Softphone | JsSIP (WebRTC) embebido en el navegador |
| Contenedores | Docker + Docker Compose |

## Inicio rápido

```bash
git clone https://github.com/sinapticaamerica/BPX-Multitennat.git
cd BPX-Multitennat
cp .env.example .env   # Editar con tus valores
docker-compose up -d
```

Accede en: **http://localhost**

## Documentación

Ver [MANUAL.md](./MANUAL.md) para la documentación técnica completa:
- Arquitectura y red Docker
- Configuración de Asterisk, Kamailio y PostgreSQL
- Referencia completa de la API REST
- Guía del Softphone WebRTC
- Aislamiento multi-tenant
- Despliegue en producción
- Solución de problemas

## Licencia

MIT © 2026 Sinaptica
