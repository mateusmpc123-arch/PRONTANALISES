# Prontanálises – Medicina Diagnóstica

Aplicação web institucional e plataforma administrativa unificada da **Prontanálises Medicina Diagnóstica** (São Miguel do Guaporé – RO), desenvolvida em React, TypeScript, Vite, Node.js, Express e banco de dados relacional persistente **MySQL / MariaDB (produção Hostinger)** com suporte opcional a SQLite nativo em desenvolvimento/testes locais.

## Stack Tecnológica

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, React Router, Recharts, Lucide Icons
- **Backend:** Node.js (**>= 22.12.0 — 22 LTS ou 24 LTS**), Express, Zod, Multer, Compression, `sanitize-html`, `mysql2` (MySQL/MariaDB obrigatório em produção) e `node:sqlite` (carregado dinamicamente apenas em desenvolvimento/teste local)
- **Automação de Implantação:** Assistente guiado em 8 etapas (`/install`) com trava permanente (`HTTP 410`), pipelines GitHub Actions (`.github/workflows/ci.yml` e `.github/workflows/deploy.yml`), central **Configurações do sistema** em `/admin` com 10 indicadores em tempo real e diagnóstico ao vivo, e backups completos AES-256-GCM (banco + mídias) com política de retenção.
- **Segurança:** Sessões assinadas com HMAC-SHA256 + `scrypt` para senhas, MFA TOTP obrigatório para equipe, `ADMIN_BOOTSTRAP_PASSCODE` obrigatório + trava permanente (`HTTP 410`), RBAC com proteção anti-escalonamento, criptografia AES-256-GCM para backups e laudos internos, sanitização HTML por allowlist (`sanitize-html`), verificação exata de origem CSRF, proteção anti-SSRF em integrações, kill-switch clínico (`CLINICAL_MODULE_ENABLED=false` por padrão), cabeçalhos CSP/HSTS/CORS restritivos e trilha de auditoria LGPD.

## Scripts Principais

```bash
npm ci                    # Instala dependências exatamente conforme package-lock.json
npm run dev               # Inicia servidor Express + Vite em modo desenvolvimento (porta 3000)
npm run build             # Compila frontend (dist/) e servidor de produção (dist-server/server.mjs)
npm start                 # Inicia servidor definitivo de produção (node dist-server/server.mjs)
npm run db:migrate        # Aplica estrutura e carga inicial no banco configurado (.env)
npm run secrets:generate  # Gera chaves seguras para SESSION_SECRET, CLINICAL_ENCRYPTION_KEY e ADMIN_BOOTSTRAP_PASSCODE
npm run admin:create      # Cria o primeiro Superadministrador via terminal (alternativa ao /install e /admin)
npm run lint              # Valida tipagem TypeScript (tsc --noEmit)
npm run security:audit    # Audita dependências de produção (npm audit --omit=dev --audit-level=high)
npm test                  # Executa a suíte end-to-end contra o build compilado
npm run test:ci           # Executa lint + auditoria + build + testes E2E em sequência
```

## Estrutura de Pastas

- `src/`: Aplicação frontend React + módulos de servidor (`src/server/`), incluindo `/install` (`InstallPage.tsx`) e `/admin` (`AdminPage.tsx` com aba **Configurações do sistema**)
- `server.ts`: Ponto de entrada Express unificado (carrega `preload.ts`, API, arquivos estáticos `dist/`, fallback SPA e rotina opcional de backup)
- `.github/workflows/`: Pipelines de CI (`ci.yml`) e Deploy (`deploy.yml`) para Node.js 22 LTS
- `database/database.sql`: Script SQL completo (MySQL 8 / MariaDB 10.6+) para importação direta via phpMyAdmin ou CLI
- `migrations/`: Migrações versionadas e idempotentes (`001_initial_schema.sql`, `002_seed_institutional_data.sql`)
- `scripts/`: Utilitários CLI de migração, geração de chaves e criação inicial de administrador
- `public/images/original/`: Imagens e logotipos oficiais preservados
- `storage/` e `data/`: Armazenamento persistente em runtime (não versionados no Git)

## Guias Operacionais

- **[INSTALACAO-HOSTINGER.md](./INSTALACAO-HOSTINGER.md)** — Guia passo a passo para publicação na Hostinger (Node.js 22/24 LTS + MySQL, assistente `/install`, variáveis, domínio e SSL)
- **[AUTOMACAO-GITHUB.md](./AUTOMACAO-GITHUB.md)** — Fluxo completo Google AI Studio → GitHub → GitHub Actions → Hostinger, proteção de branch e rollback seguro
- **[BACKUP-E-RESTAURACAO.md](./BACKUP-E-RESTAURACAO.md)** — Backups completos criptografados (AES-256-GCM), política de retenção, guarda de chave offline e restauração
- **[SEGURANCA.md](./SEGURANCA.md)** — Política técnica de segurança, trava pós-instalação, RBAC, MFA, LGPD e proteção de dados de saúde
- **[docs/MANUAL_TECNICO_E_ADMINISTRATIVO.md](./docs/MANUAL_TECNICO_E_ADMINISTRATIVO.md)** — Manual administrativo de operação do CMS, blog, corpo clínico, agenda e exames
