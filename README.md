# hostar.ia

PMS con IA para hostales y hoteles pequeños: 3 € por habitación al mes, mínimo 25 €.
En construcción: motor de reservas directas, cobros y venta desde asistentes de IA. Dominio previsto: hostaria.io.

## Estructura

| Carpeta           | Qué es                                                           |
| ----------------- | ---------------------------------------------------------------- |
| `apps/api`        | API en NestJS: reglas de negocio, base de datos, autenticación   |
| `apps/web`        | Panel de recepción en Next.js (puerto 4000)                      |
| `apps/widget`     | Motor de reservas directas para la web del hotel (sin construir) |
| `packages/shared` | Esquemas Zod compartidos por API y web                           |

## Arrancar en local

Requisitos: Node 24 o superior, pnpm 11 y Docker Desktop abierto.

```bash
pnpm install
pnpm db:up          # Postgres (puerto 5433) y Redis (6380) en Docker
cp apps/api/.env.example apps/api/.env.local   # y pon los valores de local
pnpm build          # compila el paquete compartido
pnpm db:migrate     # crea las tablas
pnpm dev            # API en :4001 y web en :4000
```

Las variables de cada app están en su `.env.example` (las de producción, con datos de ejemplo); en local, cada app lee su `.env.local`.

La base empieza vacía. El primer admin de la plataforma se crea a mano, una sola vez; pide la
contraseña por terminal (mínimo 14 caracteres):

```bash
pnpm build
pnpm --filter @hostaria/api create-admin --email tu@correo.es --name "Tu Nombre"
```

En producción, el mismo comando con el `DATABASE_URL` de producción (exige `sslmode=require`).

Los hoteles se dan de alta desde la consola de la plataforma (`/plataforma`), con una invitación.

Documentación de la API (con la API levantada): http://localhost:4001/api/docs

## Comprobaciones

```bash
pnpm lint        # Biome: formato y reglas
pnpm typecheck   # TypeScript en todo el monorepo
pnpm test        # tests; los de la API levantan su propio Postgres con Testcontainers
```

## Plan

El plan de negocio y el planning viven en Claude, fuera del repositorio. Orden de lo que falta:
dar de alta Stripe y probar los cobros, certificar la conexión con Channex y cobrar la
suscripción de hostar.ia. SES.Hospedajes no está en el producto.
