# zora-player-seeds

Pipeline de acuñado de semillas para el portal Magis de XuperTV, ejecutado en GitHub Actions.

## Qué es

Cada hora (cron `17 * * * *` y `47 * * * *`) o manualmente, el workflow:

1. Conecta Cloudflare WARP para evitar bloqueo de IP datacenter.
2. Verifica conectividad directa con el portal.
3. Si la IP está bloqueada, busca proxies HTTP de Latinoamérica.
4. Acuña semillas: activa sesión anónima (`v3/snToken` → `v8/active`), verifica acceso con `v3/searchByName`, y guarda `{sn, userId, userToken, mintedAt, exp}`.
5. Publica el pool en la rama `seeds`.

## Estructura

```
.github/workflows/seeds.yml    Workflow del pipeline
tools/mint-seeds.js            Lógica de acuñación
tools/seed-health.js            Salud del pool
services/zora-seeds.service/
  portal.js                     Sesión del portal (activación anónima)
  proxy-agent.js                Proxy CONNECT para LatAm
  doh-resolver.js               DNS-over-HTTPS
seeds.json                      Pool (rama seeds)
```

## Uso manual

```bash
node tools/mint-seeds.js --count 30 --pool seeds.json --out seeds.json
node tools/seed-health.js --file seeds.json
```

## Workflow manual

Desde GitHub Actions → `seeds` → `Run workflow`:
- `count`: semillas a acuñar (default 60)
- `ttl_hours`: vida de cada semilla (default 16)
- `budget_ms`: presupuesto de tiempo (default 600000 = 10 min)